import { afterAll, beforeAll, expect, it } from 'vitest';
import { getEventDetail } from '../src/modules/events/event-access.ts';
import { createTestContext, seedEvent, seedUser } from './helpers.ts';

let t: Awaited<ReturnType<typeof createTestContext>>;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(() => t.close());

it('freezes participants and prizes in the database once the event is locked', async () => {
  const user = await seedUser(t.context);
  const id = await seedEvent(t.context, user, { count: 5, quantities: [2, 1], status: 'READY' });
  for (const sql of [
    'DELETE FROM participants WHERE event_id = $1',
    "UPDATE participants SET display_name = 'x' WHERE event_id = $1",
    'UPDATE prizes SET quantity = 5 WHERE event_id = $1',
    "INSERT INTO participants (event_id, display_name, normalized_name) VALUES ($1, 'x', 'x')",
  ])
    await expect(t.pool.query(sql, [id])).rejects.toThrow('event is locked');
  expect(await getEventDetail(t.context.db, user, id)).toMatchObject({
    participantCount: 5,
    plannedWinners: 3,
    remainingParticipants: 5,
    readiness: [],
  });
});

it('keeps people and prizes in their event, results in place and a started event closed', async () => {
  const user = await seedUser(t.context);
  const id = await seedEvent(t.context, user, { count: 5, quantities: [2], status: 'READY' });
  const draft = await seedEvent(t.context, user, { count: 0, quantities: [] });
  for (const table of ['participants', 'prizes'])
    await expect(
      t.pool.query(`UPDATE ${table} SET event_id = $2 WHERE event_id = $1`, [id, draft]),
    ).rejects.toThrow('cannot move to another event');
  for (const table of ['draws', 'audit_logs', 'participants', 'events'])
    await expect(t.pool.query(`TRUNCATE ${table} CASCADE`)).rejects.toThrow('append-only');

  const setStatus = (status: string) =>
    t.pool.query('UPDATE events SET status = $2 WHERE id = $1', [id, status]);
  await setStatus('DRAFT');
  await setStatus('READY');
  for (const started of ['ACTIVE', 'COMPLETED', 'ARCHIVED']) {
    await setStatus(started);
    for (const back of ['DRAFT', 'READY'])
      await expect(setStatus(back)).rejects.toThrow('cannot be opened again');
  }
});

it('hides events from other organizers', async () => {
  const id = await seedEvent(t.context, await seedUser(t.context), { count: 1, quantities: [1] });
  await expect(getEventDetail(t.context.db, await seedUser(t.context), id)).rejects.toMatchObject({
    status: 404,
  });
  await expect(
    getEventDetail(t.context.db, await seedUser(t.context, 'admin'), id),
  ).resolves.toBeTruthy();
});
