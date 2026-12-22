import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { sessions } from '../src/database/schema.ts';
import { hashToken } from '../src/modules/auth/session.ts';
import { createTestContext, seedEvent, seedUser } from './helpers.ts';

let t: Awaited<ReturnType<typeof createTestContext>>;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(() => t?.close());

it('appends prizes, reorders only the full set and freezes them in READY', async () => {
  const user = await seedUser(t.context);
  const id = await seedEvent(t.context, user, { count: 4, quantities: [] });
  const token = randomBytes(32).toString('base64url');
  await t.context.db.insert(sessions).values({
    userId: user.id,
    tokenHash: hashToken(t.context, token),
    expiresAt: new Date(Date.now() + 60_000),
  });
  const api = request.agent(createApp(t.context));
  api.set('Cookie', `macs_raffle=${token}`).set('Origin', t.context.config.APP_URL);
  const event = `/api/events/${id}`;
  const path = `${event}/prizes`;
  const first = await api.post(path).send({ name: 'Kitap', quantity: 1 }).expect(201);
  const second = await api.post(path).send({ name: 'Bilet', quantity: 1 }).expect(201);
  const a = first.body.event.prizes[0].id as string;
  const b = second.body.event.prizes[1].id as string;
  expect(second.body.event.prizes).toMatchObject([
    { id: a, drawOrder: 0 },
    { id: b, drawOrder: 1 },
  ]);
  await api
    .put(`${path}/order`)
    .send({ prizeIds: [a, a] })
    .expect(400);
  // Another tab added or deleted a prize meanwhile.
  for (const prizeIds of [[b], [a, randomUUID()]]) {
    const stale = await api.put(`${path}/order`).send({ prizeIds }).expect(409);
    expect(stale.body.error.code).toBe('STALE_REVISION');
  }
  const ordered = await api
    .put(`${path}/order`)
    .send({ prizeIds: [b, a] })
    .expect(200);
  expect(ordered.body.event).toMatchObject({
    revision: 3,
    prizes: [
      { id: b, drawOrder: 0 },
      { id: a, drawOrder: 1 },
    ],
  });
  const edited = await api
    .patch(`${path}/${a}`)
    .send({ name: 'Yeni kitap', quantity: 2 })
    .expect(200);
  expect(edited.body.event.plannedWinners).toBe(3);
  await api.post(`${event}/lock`).send({ revision: 4 }).expect(200);
  await api.delete(`${path}/${a}`).expect(409);
  await api.post(path).send({ name: 'Yeni', quantity: 1 }).expect(409);
});
