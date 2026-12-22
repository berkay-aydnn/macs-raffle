import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { participants, sessions } from '../src/database/schema.ts';
import { hashToken } from '../src/modules/auth/session.ts';
import { createTestContext, seedUser } from './helpers.ts';

let t: Awaited<ReturnType<typeof createTestContext>>;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(() => t?.close());

async function setup() {
  const app = createApp(t.context);
  const user = await seedUser(t.context);
  const token = randomBytes(32).toString('base64url');
  await t.context.db.insert(sessions).values({
    userId: user.id,
    tokenHash: hashToken(t.context, token),
    expiresAt: new Date(Date.now() + 60_000),
  });
  const origin = t.context.config.APP_URL;
  const admin = request.agent(app);
  admin.set('Cookie', `macs_raffle=${token}`).set('Origin', origin);
  const { event } = (await admin.post('/api/events').send({ name: 'Kış Buluşması' }).expect(201))
    .body;
  const phone = () => request.agent(app).set('Origin', origin);
  /** A phone that has opened the form. */
  const visitor = async () => {
    const agent = phone();
    await agent.get(`/api/join/${event.joinCode}`).expect(200);
    return agent;
  };
  return {
    admin,
    phone,
    visitor,
    path: `/api/events/${event.id}`,
    id: event.id as string,
    join: `/api/join/${event.joinCode}`,
  };
}

it('registers each phone once, also when the submit is repeated', async () => {
  const { admin, phone, visitor, path, join } = await setup();
  const first = phone();
  expect((await first.get(join).expect(200)).body).toEqual({
    eventName: 'Kış Buluşması',
    open: true,
    ended: false,
    me: null,
  });
  const body = { name: '  Işıl   Şen ', studentNo: '1521 2019 1001' };
  const me = { name: 'Işıl Şen' };
  expect((await first.post(join).send(body).expect(200)).body.me).toEqual(me);
  expect((await first.post(join).send(body).expect(200)).body.me).toEqual(me);
  expect(
    (await first.post(join).send({ name: 'Başka Biri', studentNo: null }).expect(200)).body.me,
  ).toEqual(me);
  expect((await first.get(join).expect(200)).body.me).toEqual(me);

  const taken = await (await visitor()).post(join).send(body).expect(409);
  expect(taken.body.error.fields.studentNo).toContain('zaten kayıt var');
  expect(JSON.stringify(taken.body)).not.toContain('Işıl');
  await (await visitor()).post(join).send({ name: 'Can Arı', studentNo: null }).expect(200);

  // Without cookies a repeat could not be recognised, so nothing is written.
  const guest = { name: 'Çerezsiz Kişi', studentNo: null };
  const refused = await phone().post(join).send(guest).expect(400);
  expect(refused.body.error.message).toContain('görevliye');

  const list = (await admin.get(`${path}/participants`).expect(200)).body;
  expect(list.items).toMatchObject([
    { name: 'Işıl Şen', externalId: '152120191001', viaQr: true },
    { name: 'Can Arı', externalId: null, viaQr: true },
  ]);
});

it('rejects half names, wrong numbers and unknown codes', async () => {
  const { phone, join } = await setup();
  for (const name of ['Ali', '', '123 456', 'Ali <b>', 'Ali 1'])
    await phone().post(join).send({ name, studentNo: null }).expect(400);
  for (const studentNo of ['12', 'abcdef', '', undefined])
    await phone().post(join).send({ name: 'Ali Can', studentNo }).expect(400);
  await phone().get('/api/join/yok').expect(404);
  await phone().post('/api/join/yok').send({ name: 'Ali Can', studentNo: null }).expect(404);
});

it('needs registration to be closed before locking, and a renewed code replaces the old one', async () => {
  const { admin, phone, visitor, path, join } = await setup();
  await admin.post(`${path}/prizes`).send({ name: 'Kitap', quantity: 1 }).expect(201);
  const late = phone();
  await (await visitor()).post(join).send({ name: 'Ali Can', studentNo: null }).expect(200);
  const revision = async () => (await admin.get(path)).body.event.revision as number;

  const open = await admin
    .post(`${path}/lock`)
    .send({ revision: await revision() })
    .expect(409);
  expect(open.body.error).toMatchObject({ code: 'NOT_READY', message: 'QR kaydını kapatın.' });

  await admin.post(`${path}/registration`).send({ open: false }).expect(200);
  // Closed, but it may open again: the poster can hang before the event starts.
  expect((await late.get(join).expect(200)).body).toMatchObject({ open: false, ended: false });
  await late.post(join).send({ name: 'Geç Kalan', studentNo: null }).expect(409);

  const renewed = await admin
    .post(`${path}/registration`)
    .send({ open: true, renewCode: true })
    .expect(200);
  await late.get(join).expect(404);
  const code = renewed.body.event.joinCode as string;
  await late.post(`/api/join/${code}`).send({ name: 'Geç Kalan', studentNo: null }).expect(200);

  await admin.post(`${path}/registration`).send({ open: false }).expect(200);
  await admin
    .post(`${path}/lock`)
    .send({ revision: await revision() })
    .expect(200);
  const locked = await phone().get(`/api/join/${code}`).expect(200);
  expect(locked.body).toMatchObject({ open: false, ended: true });
  await admin.post(`${path}/registration`).send({ open: true }).expect(409);
  await phone().post(`${path}/registration`).send({ open: true }).expect(401);
});

it('takes 200 people at once without losing or repeating anyone', async () => {
  const { phone, id, join } = await setup();
  const replies = await Promise.all(
    Array.from({ length: 200 }, async (_, i) => {
      const agent = phone();
      const send = () =>
        agent.post(join).send({ name: 'Ali Yılmaz', studentNo: String(100_000 + i) });
      await agent.get(join);
      return Promise.all([send(), send()]);
    }),
  );
  expect(replies.flat().every((reply) => reply.status === 200)).toBe(true);
  const rows = await t.context.db.select().from(participants).where(eq(participants.eventId, id));
  expect(rows).toHaveLength(200);
  expect(new Set(rows.map((row) => row.deviceHash)).size).toBe(200);
  expect(new Set(rows.map((row) => row.externalId)).size).toBe(200);
});
