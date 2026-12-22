import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { DrawResponse, PresentationState, User } from '@macs/shared';
import { events, participants, presentationAccess } from '../src/database/schema.ts';
import { randomNames } from '../src/modules/draws/reel.ts';
import { completeEvent, draw, reveal } from '../src/modules/draws/service.ts';
import { getEventDetail } from '../src/modules/events/event-access.ts';
import {
  createPresentationLink,
  getPresentationState,
  revokePresentationLinks,
} from '../src/modules/presentation/service.ts';
import { createTestContext, seedEvent, seedUser } from './helpers.ts';

let t: Awaited<ReturnType<typeof createTestContext>>;
let user: User;
beforeAll(async () => {
  t = await createTestContext();
  user = await seedUser(t.context);
});
afterAll(() => t.close());

async function open(id: string) {
  const link = await createPresentationLink(t.context, user, id);
  return { link, token: link.path.split('#t=')[1]! };
}
async function next(id: string, count = 1): Promise<DrawResponse> {
  const event = await getEventDetail(t.context.db, user, id);
  return draw(t.context, user, id, randomUUID(), {
    revision: event.revision,
    prizeId: event.activePrizeId!,
    count,
  });
}
const counters = (s: PresentationState) => ({
  status: s.status,
  drawn: s.prize?.drawn,
  remainingParticipants: s.remainingParticipants,
  totalWinners: s.totalWinners,
  latest: s.latest,
  recent: s.recent,
});

it('leaks nothing before the reveal, not even through an early completion', async () => {
  const id = await seedEvent(t.context, user, { count: 200, quantities: [2, 1] });
  // Unique first names survive masking, so any leaked winner is recognisable.
  await t.pool.query(
    `UPDATE participants SET display_name = 'M' || external_participant_id || 'x Soyad' WHERE event_id = $1`,
    [id],
  );
  await t.context.db
    .update(events)
    .set({ status: 'READY', maskNames: true })
    .where(eq(events.id, id));
  const { token } = await open(id);
  const state = () => getPresentationState(t.context, id, token);

  expect(await state()).toMatchObject({
    phase: 'idle',
    status: 'READY',
    drawKey: null,
    prize: { name: 'Ödül 1', drawn: 0 },
    remainingParticipants: 200,
    plannedWinners: 3,
  });

  const first = await next(id, 2);
  await reveal(t.context, user, id, first.requestId);
  const shown = await state();
  expect(shown).toMatchObject({
    phase: 'result',
    drawKey: first.requestId,
    revealInMs: 0,
    reelNames: [],
    prize: { name: 'Ödül 1', quantity: 2, drawn: 2 },
    remainingParticipants: 198,
    totalWinners: 2,
  });
  expect(shown.latest.map((w) => w.name)).toEqual(
    first.winners.map((w) => w.name.replace('Soyad', 'S.')),
  );

  const last = await next(id);
  await completeEvent(t.context, user, id, last.event.revision);
  const hidden = await state();
  expect(hidden).toMatchObject({
    phase: 'drawing',
    drawKey: last.requestId,
    prize: { name: 'Ödül 2', drawn: 0 },
  });
  expect(hidden.revealInMs).toBeGreaterThan(0);
  expect(counters(hidden)).toEqual({ ...counters(shown), drawn: 0, status: 'ACTIVE' });
  // Decoys come from the whole list, so only they may contain the winner, by pure chance.
  const { reelNames, ...rest } = hidden;
  const winner = last.winners[0]!;
  expect(JSON.stringify(rest)).not.toContain(winner.name.split(' ')[0]);
  for (const secret of [winner.participantId, winner.drawId, winner.name])
    expect(JSON.stringify(hidden)).not.toContain(secret);
  expect(reelNames.length).toBeGreaterThan(0);
  expect(reelNames.length).toBeLessThanOrEqual(16);
  for (const name of reelNames) expect(name).toMatch(/^M\d{5}x S\.$/);

  await reveal(t.context, user, id, last.requestId);
  const final = await state();
  expect(final).toMatchObject({
    phase: 'result',
    status: 'COMPLETED',
    totalWinners: 3,
    remainingParticipants: 197,
    prize: { name: 'Ödül 2', drawn: 1 },
  });
  expect(final.latest).toHaveLength(1);
  expect(final.recent.map((w) => w.sequenceNumber)).toEqual([2, 1]);
});

it('reveals by itself when the time has passed', async () => {
  const id = await seedEvent(t.context, user, { count: 5, quantities: [1], status: 'READY' });
  await t.context.db.update(events).set({ animationMs: 2000 }).where(eq(events.id, id));
  const { token } = await open(id);
  const { winners } = await next(id);
  expect((await getPresentationState(t.context, id, token)).phase).toBe('drawing');
  await new Promise((resolve) => setTimeout(resolve, 2100));
  const state = await getPresentationState(t.context, id, token);
  expect(state).toMatchObject({ phase: 'result', latest: [{ name: winners[0]!.name }] });
});

it('adds an ID hint only for shared names', async () => {
  const id = await seedEvent(t.context, user, { count: 3, quantities: [3] });
  for (const externalId of ['00001', '00002'])
    await t.context.db
      .update(participants)
      .set({ displayName: 'Ayşe Kaya', normalizedName: 'ayşe kaya' })
      .where(and(eq(participants.eventId, id), eq(participants.externalId, externalId)));
  await t.context.db.update(events).set({ status: 'READY' }).where(eq(events.id, id));
  const { token } = await open(id);
  const { requestId } = await next(id, 3);
  await reveal(t.context, user, id, requestId);
  const { latest } = await getPresentationState(t.context, id, token);
  expect(latest.map((w) => `${w.name}|${w.hint}`).sort()).toEqual([
    'Ayşe Kaya|001',
    'Ayşe Kaya|002',
    'Katılımcı 3|null',
  ]);
});

it('accepts only a live token of the same event', async () => {
  const id = await seedEvent(t.context, user, { count: 3, quantities: [1], status: 'READY' });
  const other = await seedEvent(t.context, user, { count: 3, quantities: [1], status: 'READY' });
  const [a, b, foreign] = [await open(id), await open(id), await open(other)];
  expect(a.link.path).toMatch(new RegExp(`^/presentation/${id}#t=[\\w-]{43}$`));
  const lifetime = Date.parse(a.link.expiresAt) - Date.now();
  expect(Math.abs(lifetime - 24 * 3600_000)).toBeLessThan(60_000);

  const denied = (token: string | undefined, eventId = id) =>
    expect(getPresentationState(t.context, eventId, token)).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
  await getPresentationState(t.context, id, a.token);
  await getPresentationState(t.context, id, b.token);
  await denied(undefined);
  await denied('x'.repeat(43));
  await denied(foreign.token);
  await denied(a.token, randomUUID());

  const stored = await t.context.db.select().from(presentationAccess);
  expect(JSON.stringify(stored)).not.toContain(a.token);

  await t.pool.query(
    "UPDATE presentation_access SET expires_at = now() - interval '1 second' WHERE event_id = $1",
    [other],
  );
  await denied(foreign.token, other);

  await expect(
    revokePresentationLinks(t.context, await seedUser(t.context), id),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  await revokePresentationLinks(t.context, user, id);
  await denied(a.token);
  await denied(b.token);
});

it('samples decoys from 20,000 participants without reading the list', async () => {
  const id = await seedEvent(t.context, user, { count: 20_000, quantities: [1], status: 'READY' });
  await t.pool.query('ANALYZE participants');
  const names = await randomNames(t.context.db, id, 16);
  expect(new Set(names).size).toBeGreaterThan(12);
  expect(names).not.toEqual(await randomNames(t.context.db, id, 16));

  const { token } = await open(id);
  await next(id);
  const started = performance.now();
  for (let i = 0; i < 20; i++) await getPresentationState(t.context, id, token);
  const average = (performance.now() - started) / 20;
  console.log(`presentation state, 20,000 participants: ${average.toFixed(1)} ms`);
  expect(average).toBeLessThan(250);
});

it('still has a decoy for a single participant', async () => {
  const id = await seedEvent(t.context, user, { count: 1, quantities: [1] });
  expect(await randomNames(t.context.db, id, 16)).toEqual(['Katılımcı 1']);
});
