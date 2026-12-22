import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { DrawResponse, User } from '@macs/shared';
import { draws } from '../src/database/schema.ts';
import { draw, reveal } from '../src/modules/draws/service.ts';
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
const rowsOf = (id: string) => t.context.db.select().from(draws).where(eq(draws.eventId, id));

async function parallel(id: string, keys: string[], count = 1) {
  const { revision, prizes } = await getEventDetail(t.context.db, user, id);
  const settled = await Promise.allSettled(
    keys.map((key) => draw(t.context, user, id, key, { revision, prizeId: prizes[0]!.id, count })),
  );
  const ok = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  const codes = settled
    .filter((r) => r.status === 'rejected')
    .map((r) => (r.reason as { code?: string }).code);
  return { ok, codes };
}
const keys = (n: number) => Array.from({ length: n }, () => randomUUID());

it('lets exactly one of 30 requests with the same revision win', async () => {
  const id = await ready(100, [50]);
  const { ok, codes } = await parallel(id, keys(30));
  expect(ok).toHaveLength(1);
  expect(codes).toEqual(Array(29).fill('STALE_REVISION'));
  expect(await rowsOf(id)).toHaveLength(1);
});

it('processes 30 requests with the same key once', async () => {
  const id = await ready(100, [50]);
  const { ok } = await parallel(id, Array(30).fill(randomUUID()), 3);
  expect(ok).toHaveLength(30);
  expect(ok.filter((r) => !r.replayed)).toHaveLength(1);
  for (const reply of ok) expect(reply.winners).toEqual(ok[0]!.winners);
  expect(await rowsOf(id)).toHaveLength(3);
});

/** Operators who reload the revision and try again, as impatient people do. */
async function hammer(id: string, workers: number, count: number) {
  const { prizes } = await getEventDetail(t.context.db, user, id);
  const results: DrawResponse[] = [];
  const codes = new Set<string>();
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (;;) {
        const { revision } = await getEventDetail(t.context.db, user, id);
        try {
          const result = await draw(t.context, user, id, randomUUID(), {
            revision,
            prizeId: prizes[0]!.id,
            count,
          });
          results.push(result);
          await reveal(t.context, user, id, result.requestId);
        } catch (error) {
          const { code } = error as { code: string };
          codes.add(code);
          if (code !== 'STALE_REVISION' && code !== 'DRAW_PENDING') return;
        }
      }
    }),
  );
  codes.delete('STALE_REVISION');
  codes.delete('DRAW_PENDING');
  return { results, codes: [...codes] };
}

it('never exceeds a prize capacity of 3', async () => {
  const id = await ready(50, [3, 10]);
  const { results, codes } = await hammer(id, 10, 1);
  expect(results).toHaveLength(3);
  expect(codes).toEqual(['PRIZE_EXHAUSTED']);
  const rows = await rowsOf(id);
  expect(new Set(rows.map((row) => row.participantId)).size).toBe(3);
});

it('never repeats a winner while parallel operators empty the pool', async () => {
  const id = await ready(40, [100]);
  const { results, codes } = await hammer(id, 10, 2);
  expect(results).toHaveLength(20);
  expect(codes).toEqual(['POOL_EXHAUSTED']);
  const rows = await rowsOf(id);
  expect(new Set(rows.map((row) => row.participantId)).size).toBe(40);
  expect(rows.map((row) => row.sequenceNumber).sort((a, b) => a - b)).toEqual(
    Array.from({ length: 40 }, (_, i) => i + 1),
  );
});
