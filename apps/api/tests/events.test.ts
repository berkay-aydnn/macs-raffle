import { createHash, randomBytes, randomUUID } from 'node:crypto';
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

async function session(role: 'organizer' | 'admin' = 'organizer') {
  const user = await seedUser(t.context, role);
  const token = randomBytes(32).toString('base64url');
  await t.context.db.insert(sessions).values({
    userId: user.id,
    tokenHash: hashToken(t.context, token),
    expiresAt: new Date(Date.now() + 60_000),
  });
  return { user, cookie: `macs_raffle=${token}` };
}

it('isolates organizers and allows administrators to manage all events', async () => {
  const api = request(createApp(t.context));
  const owner = await session();
  const another = await session();
  const admin = await session('admin');
  const origin = t.context.config.APP_URL;
  const created = await api
    .post('/api/events')
    .set('Origin', origin)
    .set('Cookie', owner.cookie)
    .send({ name: 'Etkinlik' })
    .expect(201);
  const path = `/api/events/${created.body.event.id}`;
  await api.get(path).expect(401);
  await api.get(path).set('Cookie', another.cookie).expect(404);
  await api
    .patch(path)
    .set('Origin', origin)
    .set('Cookie', another.cookie)
    .send({ name: 'Yeni' })
    .expect(404);
  await api.get('/api/events').set('Cookie', another.cookie).expect(200, { events: [] });
  const list = await api.get('/api/events').set('Cookie', admin.cookie).expect(200);
  expect(list.body.events).toEqual([
    expect.objectContaining({ id: created.body.event.id, plannedWinners: 0 }),
  ]);
  await api.get('/api/events/not-a-uuid').set('Cookie', owner.cookie).expect(404);
  await api.delete(path).set('Origin', origin).set('Cookie', admin.cookie).expect(204);
  await api.get(path).set('Cookie', owner.cookie).expect(404);
});

it('enforces readiness, canonical hash, revisions and status transitions', async () => {
  const api = request(createApp(t.context));
  const { user, cookie } = await session();
  const id = await seedEvent(t.context, user, { count: 2, quantities: [1] });
  const empty = await seedEvent(t.context, user, { count: 0, quantities: [] });
  const origin = t.context.config.APP_URL;
  const path = `/api/events/${id}`;
  const transition = (name: string, revision: number) =>
    api.post(`${path}/${name}`).set('Origin', origin).set('Cookie', cookie).send({ revision });
  const unready = await api
    .post(`/api/events/${empty}/lock`)
    .set('Origin', origin)
    .set('Cookie', cookie)
    .send({ revision: 0 })
    .expect(409);
  expect(unready.body.error).toMatchObject({ code: 'NOT_READY', message: 'Katılımcı ekleyin.' });

  const { rows } = await t.pool.query(
    'SELECT id, external_participant_id, display_name FROM participants WHERE event_id=$1 ORDER BY id',
    [id],
  );
  const hash = createHash('sha256')
    .update(
      rows
        .map(
          (row) => JSON.stringify([row.id, row.external_participant_id, row.display_name]) + '\n',
        )
        .join(''),
    )
    .digest('hex');
  const ready = await transition('lock', 0).expect(200);
  expect(ready.body.event).toMatchObject({
    status: 'READY',
    revision: 1,
    participantListHash: hash,
  });
  const stale = await transition('unlock', 0).expect(409);
  expect(stale.body.error.code).toBe('STALE_REVISION');
  const draft = await transition('unlock', 1).expect(200);
  expect(draft.body.event).toMatchObject({
    status: 'DRAFT',
    revision: 2,
    participantListHash: null,
  });
  await transition('lock', 2).expect(200);
  const deletable = await seedEvent(t.context, user, {
    count: 1,
    quantities: [1],
    status: 'READY',
  });
  await api
    .delete(`/api/events/${deletable}`)
    .set('Origin', origin)
    .set('Cookie', cookie)
    .expect(204);
  const readyAgain = await api.get(path).set('Cookie', cookie).expect(200);
  const draw = await api
    .post(`${path}/draw`)
    .set('Origin', origin)
    .set('Cookie', cookie)
    .set('Idempotency-Key', randomUUID())
    .send({ revision: 3, prizeId: readyAgain.body.event.activePrizeId, count: 1 })
    .expect(200);
  expect(draw.body.event.status).toBe('ACTIVE');
  await api
    .patch(path)
    .set('Origin', origin)
    .set('Cookie', cookie)
    .send({ name: 'Geç değişiklik' })
    .expect(409);
  const settings = await api
    .patch(path)
    .set('Origin', origin)
    .set('Cookie', cookie)
    .send({ soundEnabled: true })
    .expect(200);
  expect(settings.body.event).toMatchObject({ revision: 5, soundEnabled: true });
  await transition('complete', 4).expect(409);
  const complete = await transition('complete', 5).expect(200);
  expect(complete.body.event).toMatchObject({
    status: 'COMPLETED',
    revision: 6,
    completedAt: expect.any(String),
  });
  const archived = await transition('archive', 6).expect(200);
  expect(archived.body.event).toMatchObject({ status: 'ARCHIVED', revision: 7 });
});
