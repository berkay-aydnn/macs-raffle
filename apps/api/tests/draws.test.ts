import { randomInt, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '@macs/shared';
import type { Context } from '../src/context.ts';
import { drawRequests, draws, events } from '../src/database/schema.ts';
import { ALGORITHM_VERSION, pickWinners } from '../src/modules/draws/pick.ts';
import {
  archiveEvent,
  completeEvent,
  draw,
  getAudit,
  reveal,
} from '../src/modules/draws/service.ts';
import { getEventDetail } from '../src/modules/events/event-access.ts';
import { createTestContext, seedEvent, seedUser } from './helpers.ts';

let t: Awaited<ReturnType<typeof createTestContext>>;
let user: User;
beforeAll(async () => {
  t = await createTestContext();
  user = await seedUser(t.context);
});
afterAll(() => t.close());

const ready = (count: number, quantities: number[]) =>
  seedEvent(t.context, user, { count, quantities, status: 'READY' });
const detail = (id: string) => getEventDetail(t.context.db, user, id);
const rowsOf = (id: string) =>
  t.context.db.select().from(draws).where(eq(draws.eventId, id)).orderBy(draws.sequenceNumber);

/** Draws and reveals `count` winners of the active prize with the current revision. */
async function next(id: string, count = 1, key = randomUUID(), context: Context = t.context) {
  const event = await detail(id);
  const prizeId = event.activePrizeId ?? event.prizes[0]!.id;
  const result = await draw(context, user, id, key, { revision: event.revision, prizeId, count });
  await reveal(context, user, id, result.requestId);
  return result;
}

describe('pickWinners', () => {
  const ids = Array.from({ length: 10 }, (_, i) => `p${i}`);

  it('returns distinct ids and the shrinking pool size, leaving the input alone', () => {
    const picks = pickWinners(ids, 10, randomInt);
    expect(new Set(picks.map((p) => p.participantId)).size).toBe(10);
    expect(picks.map((p) => p.eligibleCount)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(ids[0]).toBe('p0');
  });

  it('rejects an oversized count and a broken random source', () => {
    expect(() => pickWinners(ids, 11, randomInt)).toThrow(RangeError);
    expect(() => pickWinners(ids, 1, () => 10)).toThrow(RangeError);
  });

  it('is uniform for every position with the real CSPRNG', () => {
    const rounds = 20_000;
    const counts = [0, 1, 2].map(() => new Map(ids.map((id) => [id, 0])));
    for (let i = 0; i < rounds; i++)
      pickWinners(ids, 3, randomInt).forEach((p, position) =>
        counts[position]!.set(p.participantId, counts[position]!.get(p.participantId)! + 1),
      );
    const expected = rounds / ids.length;
    for (const position of counts) {
      const chi2 = [...position.values()].reduce((s, n) => s + (n - expected) ** 2 / expected, 0);
      // 9 degrees of freedom: a fair source exceeds 60 with probability below 1e-8.
      expect(chi2).toBeLessThan(60);
    }
  });
});

it.each([1, 10, 100, 1000])('draws every one of %i participants exactly once', async (size) => {
  const id = await ready(size, [size]);
  for (let left = size; left > 0; left -= 100) await next(id, Math.min(left, 100));
  const rows = await rowsOf(id);
  expect(rows.map((row) => row.sequenceNumber)).toEqual(
    Array.from({ length: size }, (_, i) => i + 1),
  );
  expect(rows.map((row) => row.eligibleCount)).toEqual(
    Array.from({ length: size }, (_, i) => size - i),
  );
  expect(new Set(rows.map((row) => row.participantId)).size).toBe(size);
});

it('draws from a pool of 10,000', async () => {
  const id = await ready(10_000, [300]);
  for (let i = 0; i < 3; i++) await next(id, 100);
  const rows = await rowsOf(id);
  expect(new Set(rows.map((row) => row.participantId)).size).toBe(300);
  expect(rows.at(-1)!.eligibleCount).toBe(9701);
});

it('rejects the 101st draw of 100 participants', async () => {
  const id = await ready(100, [60, 60]);
  const winners: string[] = [];
  for (let i = 0; i < 100; i++) winners.push((await next(id)).winners[0]!.participantId);
  expect(new Set(winners).size).toBe(100);
  await expect(next(id)).rejects.toMatchObject({ code: 'POOL_EXHAUSTED' });

  const full = await ready(5, [1]);
  await next(full);
  await expect(next(full)).rejects.toMatchObject({ code: 'PRIZE_EXHAUSTED' });
});

it('starts the event, bumps the revision once and writes an audit row without names', async () => {
  const id = await ready(10, [3]);
  const before = await detail(id);
  const key = randomUUID();
  const result = await next(id, 3, key);
  expect(result).toMatchObject({ replayed: false, event: { status: 'ACTIVE', winnerCount: 3 } });
  expect(result.event.revision).toBe(before.revision + 1);
  expect(result.event.startedAt).not.toBeNull();
  expect(result.revealInMs).toBeGreaterThan(3000);
  expect(result.revealInMs).toBeLessThanOrEqual(4000);
  expect(result.reelNames.length).toBeGreaterThan(0);
  expect(result.reelNames.length).toBeLessThanOrEqual(24);

  const entries = await getAudit(t.context, user, id);
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    action: 'draw.completed',
    actor: user.username,
    metadata: {
      requestId: result.requestId,
      drawIds: result.winners.map((w) => w.drawId),
      participantIds: result.winners.map((w) => w.participantId),
      sequenceNumbers: [1, 2, 3],
      eligibleCount: 10,
      algorithmVersion: ALGORITHM_VERSION,
    },
  });
  expect(JSON.stringify(entries)).not.toContain('Katılımcı');
  expect(JSON.stringify(entries)).not.toContain(key);
});

it('validates key, revision, prize order, capacity, state and ownership', async () => {
  const id = await ready(10, [2, 2]);
  const { revision, prizes } = await detail(id);
  const input = { revision, prizeId: prizes[0]!.id, count: 1 };
  const attempt = (key: string | undefined, change: Partial<typeof input> = {}) =>
    draw(t.context, user, id, key, { ...input, ...change });
  await expect(attempt(undefined)).rejects.toMatchObject({ code: 'VALIDATION' });
  await expect(attempt('nope')).rejects.toMatchObject({ code: 'VALIDATION' });
  await expect(attempt(randomUUID(), { revision: revision + 1 })).rejects.toMatchObject({
    code: 'STALE_REVISION',
  });
  await expect(attempt(randomUUID(), { prizeId: prizes[1]!.id })).rejects.toMatchObject({
    code: 'INVALID_STATE',
  });
  await expect(attempt(randomUUID(), { count: 3 })).rejects.toMatchObject({
    code: 'PRIZE_EXHAUSTED',
  });
  await expect(
    draw(t.context, await seedUser(t.context), id, randomUUID(), input),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  expect(await rowsOf(id)).toHaveLength(0);

  const draft = await seedEvent(t.context, user, { count: 2, quantities: [1] });
  await expect(next(draft)).rejects.toMatchObject({ code: 'INVALID_STATE' });
});

it('replays a processed key, even with a stale revision and after completion', async () => {
  const id = await ready(10, [2, 1]);
  const { revision, prizes } = await detail(id);
  const input = { revision, prizeId: prizes[0]!.id, count: 2 };
  const key = randomUUID();
  const first = await draw(t.context, user, id, key, input);
  const again = await draw(t.context, user, id, key.toUpperCase(), input);
  expect(again).toMatchObject({ replayed: true, requestId: first.requestId });
  expect(again.event.revision).toBe(first.event.revision);

  await completeEvent(t.context, user, id, first.event.revision);
  const late = await draw(t.context, user, id, key, input);
  expect(late).toMatchObject({ replayed: true, winners: first.winners });
  await expect(draw(t.context, user, id, key, { ...input, count: 1 })).rejects.toMatchObject({
    code: 'IDEMPOTENCY_MISMATCH',
  });
  await expect(
    draw(t.context, user, id, key, { ...input, prizeId: prizes[1]!.id }),
  ).rejects.toMatchObject({ code: 'IDEMPOTENCY_MISMATCH' });
  await expect(next(id)).rejects.toMatchObject({ code: 'INVALID_STATE' });
  expect(await rowsOf(id)).toHaveLength(2);
});

it('refuses a new draw until the previous winner has been revealed', async () => {
  const id = await ready(10, [3]);
  const attempt = async () => {
    const { revision, prizes } = await detail(id);
    return draw(t.context, user, id, randomUUID(), { revision, prizeId: prizes[0]!.id, count: 1 });
  };
  const first = await attempt();
  await expect(attempt()).rejects.toMatchObject({ code: 'DRAW_PENDING' });
  expect(await rowsOf(id)).toHaveLength(1);
  await reveal(t.context, user, id, first.requestId);
  await attempt();
  expect(await rowsOf(id)).toHaveLength(2);
});

const requestsOf = (id: string) =>
  t.context.db.select().from(drawRequests).where(eq(drawRequests.eventId, id));

it('leaves nothing behind when the random source throws midway', async () => {
  const id = await ready(10, [5]);
  const before = await detail(id);
  let calls = 0;
  const broken: Context = {
    ...t.context,
    randomIndex: (max) => {
      if (++calls === 3) throw new Error('rng failed');
      return randomInt(max);
    },
  };
  await expect(next(id, 5, randomUUID(), broken)).rejects.toThrow('rng failed');
  expect(await detail(id)).toEqual(before);
  expect(await rowsOf(id)).toHaveLength(0);
  expect(await requestsOf(id)).toHaveLength(0);
});

it('commits all winners of a request or none', async () => {
  const id = await ready(10, [5]);
  const before = await detail(id);
  const key = randomUUID();
  // Fails on the third row, after two winners of the same request were already inserted.
  await t.pool.query(`
    CREATE FUNCTION fail_third() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.sequence_number = 3 THEN RAISE EXCEPTION 'third row'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER fail_third AFTER INSERT ON draws FOR EACH ROW EXECUTE FUNCTION fail_third();`);
  try {
    await expect(next(id, 5, key)).rejects.toThrow();
  } finally {
    await t.pool.query('DROP TRIGGER fail_third ON draws; DROP FUNCTION fail_third()');
  }
  expect(await detail(id)).toEqual(before);
  expect(await rowsOf(id)).toHaveLength(0);
  expect(await requestsOf(id)).toHaveLength(0);
  expect(await getAudit(t.context, user, id)).toHaveLength(0);
  // The same key works afterwards, because the failed attempt was never stored.
  expect(await next(id, 5, key)).toMatchObject({ replayed: false });
  expect(await rowsOf(id)).toHaveLength(5);
});

it('completes once and archives only completed events', async () => {
  const id = await ready(5, [2]);
  const start = await detail(id);
  await expect(completeEvent(t.context, user, id, start.revision)).rejects.toMatchObject({
    code: 'INVALID_STATE',
  });
  const { revision } = (await next(id)).event;
  await expect(archiveEvent(t.context, user, id, revision)).rejects.toMatchObject({
    code: 'INVALID_STATE',
  });
  await expect(completeEvent(t.context, user, id, revision - 1)).rejects.toMatchObject({
    code: 'STALE_REVISION',
  });
  const done = await completeEvent(t.context, user, id, revision);
  expect(done).toMatchObject({ status: 'COMPLETED', completedAt: expect.any(String) });
  await expect(completeEvent(t.context, user, id, done.revision)).rejects.toMatchObject({
    code: 'INVALID_STATE',
  });
  expect(await archiveEvent(t.context, user, id, done.revision)).toMatchObject({
    status: 'ARCHIVED',
  });
});

describe('database guards against direct SQL', () => {
  const insert = `INSERT INTO draws
    (event_id, request_id, participant_id, prize_id, sequence_number, operator_id, eligible_count, algorithm_version)
    VALUES ($1, $2, $3, $4, $5, $6, 1, 'manual')`;

  it('rejects duplicate winners, foreign rows, excess winners, updates and deletes', async () => {
    const id = await ready(5, [3]);
    const other = await ready(5, [3]);
    const mine = await next(id);
    const theirs = await next(other);
    const winner = mine.winners[0]!;
    const free = (
      await t.pool.query<{ id: string }>(
        'SELECT id FROM participants WHERE event_id = $1 AND id <> $2',
        [id, winner.participantId],
      )
    ).rows.map((row) => row.id);
    const values = (participant: string, prize: string, sequence: number) => [
      id,
      mine.requestId,
      participant,
      prize,
      sequence,
      user.id,
    ];

    await expect(
      t.pool.query(insert, values(winner.participantId, winner.prizeId, 2)),
    ).rejects.toThrow('draws_one_win_per_event');
    await expect(
      t.pool.query(insert, values(theirs.winners[0]!.participantId, winner.prizeId, 2)),
    ).rejects.toMatchObject({ code: '23503' });
    await expect(
      t.pool.query(insert, values(free[0]!, theirs.winners[0]!.prizeId, 2)),
    ).rejects.toMatchObject({ code: '23503' });
    await expect(
      t.pool.query('UPDATE draws SET participant_id = $2 WHERE event_id = $1', [id, free[0]]),
    ).rejects.toThrow('append-only');
    await expect(t.pool.query('DELETE FROM draws WHERE event_id = $1', [id])).rejects.toThrow(
      'append-only',
    );
    await next(id, 2);
    await expect(t.pool.query(insert, values(free[0]!, winner.prizeId, 4))).rejects.toThrow(
      'prize capacity exceeded',
    );
    await t.context.db.update(events).set({ status: 'COMPLETED' }).where(eq(events.id, id));
    await expect(t.pool.query(insert, values(free[0]!, winner.prizeId, 4))).rejects.toThrow(
      'event is not active',
    );
    expect(await rowsOf(id)).toHaveLength(3);
  });
});
