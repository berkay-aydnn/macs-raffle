import { randomBytes } from 'node:crypto';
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

async function setup(status: 'DRAFT' | 'READY' = 'DRAFT') {
  const user = await seedUser(t.context);
  const id = await seedEvent(t.context, user, { count: 0, quantities: [], status });
  const token = randomBytes(32).toString('base64url');
  await t.context.db.insert(sessions).values({
    userId: user.id,
    tokenHash: hashToken(t.context, token),
    expiresAt: new Date(Date.now() + 60_000),
  });
  const api = request.agent(createApp(t.context));
  api.set('Cookie', `macs_raffle=${token}`).set('Origin', t.context.config.APP_URL);
  return { api, id, path: `/api/events/${id}/participants` };
}

it('previews, imports, reports duplicates and resolves Turkish same-name issues', async () => {
  const { api, id, path } = await setup();
  const text =
    '\uFEFFÖĞRENCİ NO;AD;SOYAD\r\n001;IŞIK;ŞEN\r\n001;ışık;şen\r\n001;İpek;Şen\r\n\r\n002;Işık;Şen\r\n;ışık;şen\r\n;İpek;%';
  const preview = await api.post(`${path}/import`).send({ text, dryRun: true }).expect(200);
  expect(preview.body).toMatchObject({
    added: 4,
    ambiguousNames: ['IŞIK ŞEN'],
    duplicates: [{ line: 3, externalId: '001' }],
    errors: [{ line: 4 }],
    preview: [
      { name: 'IŞIK ŞEN', externalId: '001' },
      { externalId: '002' },
      { externalId: null },
      { externalId: null },
    ],
  });
  const before = await api.get(`/api/events/${id}`).expect(200);
  expect(before.body.event).toMatchObject({ participantCount: 0, revision: 0 });
  await api.post(`${path}/import`).send({ text }).expect(200);
  const after = await api.get(path).query({ q: 'IŞIK', filter: 'issues' }).expect(200);
  expect(after.body).toMatchObject({ counts: { all: 4, issues: 3 }, total: 3 });
  const wildcard = await api.get(path).query({ q: '%' }).expect(200);
  expect(wildcard.body.total).toBe(1);

  const confirmed = await api
    .post(`${path}/confirm-distinct`)
    .send({ normalizedName: 'ışık şen', group: after.body.items[0].group })
    .expect(200);
  expect(confirmed.body.event.readiness).not.toContainEqual(
    expect.objectContaining({ code: 'AMBIGUOUS_NAMES' }),
  );
  const unnamed = (after.body.items as { id: string; externalId: string | null }[]).find(
    (item) => item.externalId === null,
  )!;
  const edit = await api.patch(`${path}/${unnamed.id}`).send({ name: 'İpek %' }).expect(200);
  expect(edit.body.event.readiness).toContainEqual(
    expect.objectContaining({ code: 'AMBIGUOUS_NAMES' }),
  );
  const repeated = await api
    .post(`${path}/import`)
    .send({ text: '001;Işık Şen\n001;Farklı Ad\nAyşe Demir' })
    .expect(200);
  expect(repeated.body).toMatchObject({
    added: 1,
    duplicates: [{ line: 1 }],
    errors: [{ line: 2 }],
  });
  await api.post(`${path}/bulk-delete`).send({ all: true, revision: 3 }).expect(409);
  await api.post(`${path}/bulk-delete`).send({ all: true, revision: 4 }).expect(200);
});

it('refuses numbers spoiled by Excel and numbers inside a name, and reads a dash as none', async () => {
  const { api, path } = await setup();
  const text = [
    'Ad Soyad;Öğrenci No',
    'Ayşe Demir;1,5122E+11',
    'Ece Kaya;1.5122E+11',
    'Selin Ay 151220201005;',
    'Can Arı;-',
    'Can Arı;-',
  ].join('\n');
  const report = (await api.post(`${path}/import`).send({ text }).expect(200)).body;
  expect(report).toMatchObject({
    added: 2,
    duplicates: [],
    ambiguousNames: ['Can Arı'],
    errors: [
      { line: 2, message: expect.stringContaining('Excel') },
      { line: 3, message: expect.stringContaining('Excel') },
      { line: 4, message: expect.stringContaining('Adın içinde numara var') },
    ],
    preview: [
      { name: 'Can Arı', externalId: null },
      { name: 'Can Arı', externalId: null },
    ],
  });
  // The same person twice in a numbered list is asked about, as in a plain one.
  const list = await api
    .post(`${path}/import`)
    .send({ text: '1. Ali Yılmaz\n2. Veli Can\n3. Ali Yılmaz', dryRun: true })
    .expect(200);
  expect(list.body.ambiguousNames).toContain('Ali Yılmaz');
});

it('asks again when someone joins a confirmed group of namesakes', async () => {
  const { api, path } = await setup();
  const open = async () =>
    (await api.get(path).query({ filter: 'issues' }).expect(200)).body.total as number;
  const seen = async () =>
    (await api.get(path).query({ filter: 'issues' }).expect(200)).body.items[0].group as string;
  const confirm = async (group?: string) =>
    api
      .post(`${path}/confirm-distinct`)
      .send({ normalizedName: 'ali yılmaz', group: group ?? (await seen()) });
  await api.post(`${path}/import`).send({ text: 'Ali Yılmaz\nAli Yılmaz' }).expect(200);

  // Another tab adds a third record before the confirmation arrives.
  const before = await seen();
  await api.post(path).send({ name: 'Ali Yılmaz' }).expect(201);
  expect((await confirm(before)).body.error.code).toBe('STALE_REVISION');
  expect(await open()).toBe(3);
  // Someone with another name does not disturb the question.
  const current = await seen();
  await api.post(path).send({ name: 'Ece Kaya', externalId: '152 120 7' }).expect(201);
  expect((await api.get(path).query({ q: '1521207' })).body.items[0].name).toBe('Ece Kaya');
  expect((await confirm(current)).status).toBe(200);
  expect(await open()).toBe(0);

  const text = '101;Ali Yılmaz';
  const preview = await api.post(`${path}/import`).send({ text, dryRun: true }).expect(200);
  expect(preview.body.ambiguousNames).toEqual(['Ali Yılmaz']);
  expect(await open()).toBe(0);
  await api.post(`${path}/import`).send({ text }).expect(200);
  expect(await open()).toBe(4);

  expect((await confirm()).status).toBe(200);
  const added = await api.post(path).send({ name: 'Veli Can', externalId: '102' }).expect(201);
  expect(added.body.event.readiness).not.toContainEqual(
    expect.objectContaining({ code: 'AMBIGUOUS_NAMES' }),
  );
  const { items } = (await api.get(path).query({ q: '102' })).body as { items: { id: string }[] };
  await api
    .patch(`${path}/${items[0]!.id}`)
    .send({ name: 'Ali Yılmaz', externalId: '102' })
    .expect(200);
  expect(await open()).toBe(5);
});

it('says whose number it is when a number is used twice', async () => {
  const { api, path } = await setup();
  await api.post(path).send({ name: 'Ayşe Demir', externalId: '152120' }).expect(201);
  await api.post(path).send({ name: 'Veli Can', externalId: '152121' }).expect(201);
  const { items } = (await api.get(path).expect(200)).body as { items: { id: string }[] };
  const used = {
    code: 'CONFLICT',
    fields: { externalId: 'Bu numara “Ayşe Demir” adına kayıtlı.' },
  };
  const added = await api.post(path).send({ name: 'Ece Kaya', externalId: '152 120' }).expect(409);
  expect(added.body.error).toMatchObject(used);
  const veli = `${path}/${items[1]!.id}`;
  const edited = await api.patch(veli).send({ name: 'Veli Can', externalId: '152120' }).expect(409);
  expect(edited.body.error).toMatchObject(used);
  // Keeping one's own number is not a conflict.
  await api.patch(veli).send({ name: 'Veli Cansu', externalId: '152121' }).expect(200);
});

it('imports 10,000 rows and returns a paginated list', async () => {
  const { api, path } = await setup();
  const text = Array.from(
    { length: 10_000 },
    (_, i) => `${String(i).padStart(5, '0')}\tKatılımcı ${i}`,
  ).join('\n');
  const imported = await api.post(`${path}/import`).send({ text }).expect(200);
  expect(imported.body).toMatchObject({ added: 10_000, duplicates: [], errors: [] });
  expect(imported.body.preview).toHaveLength(10);
  const page = await api.get(path).query({ page: 100, pageSize: 100 }).expect(200);
  expect(page.body.total).toBe(10_000);
  expect(page.body.items).toHaveLength(100);
});

it('rejects writes to locked events', async () => {
  const { api, path } = await setup('READY');
  const response = await api.post(path).send({ name: 'Ayşe Demir' }).expect(409);
  expect(response.body.error.code).toBe('INVALID_STATE');
  await api.post(`${path}/import`).send({ text: 'Ayşe Demir' }).expect(409);
  await api.delete(`${path}/invalid`).expect(404);
});
