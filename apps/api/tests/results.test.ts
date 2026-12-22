import { randomUUID } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { DrawResponse, ResultsResponse, User, Winner } from '@macs/shared';
import { anonymizeEvent } from '../scripts/anonymize-event.ts';
import { participants } from '../src/database/schema.ts';
import { exportDisposition, winnersCsv } from '../src/modules/draws/export.ts';
import { drawsRouter } from '../src/modules/draws/router.ts';
import { getEventDetail } from '../src/modules/events/event-access.ts';
import { presentationRouter } from '../src/modules/presentation/router.ts';
import { AppError } from '../src/shared/http.ts';
import { createTestContext, seedEvent, seedUser } from './helpers.ts';

let t: Awaited<ReturnType<typeof createTestContext>>;
let user: User;
let current: User | undefined;
let app: express.Express;
beforeAll(async () => {
  t = await createTestContext();
  user = await seedUser(t.context);
  current = user;
  app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = current;
    next();
  });
  app.use('/api/events', drawsRouter(t.context));
  app.use('/api/presentation', presentationRouter(t.context));
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (!(error instanceof AppError)) return next(error);
    res.status(error.status).json({ error: { code: error.code, message: error.message } });
  });
});
afterAll(() => t.close());

async function drawOver(id: string, count = 1): Promise<DrawResponse> {
  const event = await getEventDetail(t.context.db, user, id);
  const response = await request(app)
    .post(`/api/events/${id}/draw`)
    .set('Idempotency-Key', randomUUID())
    .send({ revision: event.revision, prizeId: event.activePrizeId, count })
    .expect(200);
  return response.body as DrawResponse;
}

it('serves the whole flow over HTTP', async () => {
  const id = await seedEvent(t.context, user, { count: 10, quantities: [3], status: 'READY' });
  const base = `/api/events/${id}`;
  const results = async () =>
    (await request(app).get(`${base}/results`).expect(200)).body as ResultsResponse;
  expect(await results()).toMatchObject({ winners: [], pendingRequestId: null });

  await request(app)
    .post(`${base}/draw`)
    .send({ revision: 0, prizeId: randomUUID(), count: 1 })
    .expect(400);
  await request(app).post(`${base}/draw`).send({}).expect(400);

  const link = await request(app).post(`${base}/presentation-access`).expect(201);
  const token = (link.body as { path: string }).path.split('#t=')[1]!;
  const first = await drawOver(id, 2);
  expect(await results()).toMatchObject({
    winners: first.winners,
    pendingRequestId: first.requestId,
  });

  // Revealing twice is harmless and never moves the time later.
  const revealAt = async () =>
    (
      await t.pool.query<{ at: string }>(
        'SELECT reveal_at::text AS at FROM draw_requests WHERE id = $1',
        [first.requestId],
      )
    ).rows[0]!.at;
  const planned = await revealAt();
  await request(app).post(`${base}/reveal`).send({ requestId: first.requestId }).expect(204);
  const revealed = await revealAt();
  expect(revealed < planned).toBe(true);
  await request(app).post(`${base}/reveal`).send({ requestId: first.requestId }).expect(204);
  expect(await revealAt()).toBe(revealed);
  await request(app).post(`${base}/reveal`).send({ requestId: randomUUID() }).expect(404);
  const after = await results();
  expect(after.pendingRequestId).toBeNull();
  expect(after.event.revision).toBe(first.event.revision);

  const screen = await request(app)
    .get(`/api/presentation/${id}`)
    .set('Authorization', `Bearer ${token}`)
    .expect(200);
  expect(screen.body).toMatchObject({ phase: 'result', totalWinners: 2 });
  await request(app).get(`/api/presentation/${id}`).expect(401);
  await request(app).delete(`${base}/presentation-access`).expect(204);
  await request(app)
    .get(`/api/presentation/${id}`)
    .set('Authorization', `Bearer ${token}`)
    .expect(401);

  const { revision } = after.event;
  const done = await request(app).post(`${base}/complete`).send({ revision }).expect(200);
  expect(done.body).toMatchObject({ event: { status: 'COMPLETED' } });
  await request(app).post(`${base}/complete`).send({ revision }).expect(409);
  const archived = await request(app)
    .post(`${base}/archive`)
    .send({ revision: revision + 1 })
    .expect(200);
  expect(archived.body).toMatchObject({ event: { status: 'ARCHIVED' } });
  const trail = await request(app).get(`${base}/audit`).expect(200);
  expect((trail.body as { entries: { action: string }[] }).entries.map((e) => e.action)).toEqual([
    'event.archived',
    'event.completed',
    'presentation.links_revoked',
    'draw.completed',
    'presentation.link_created',
  ]);

  const csv = await request(app).get(`${base}/export`).expect(200);
  expect(csv.headers['content-type']).toBe('text/csv; charset=utf-8');
  expect(csv.headers['content-disposition']).toContain('filename="Test-etkinligi-sonuclar.csv"');
  expect(csv.text).toContain(`1;Ödül 1;${first.winners[0]!.name};`);
});

it('needs a session and hides events of other organizers', async () => {
  const id = await seedEvent(t.context, user, { count: 1, quantities: [1], status: 'READY' });
  const paths = ['results', 'audit', 'export'];
  try {
    current = await seedUser(t.context);
    for (const path of paths) await request(app).get(`/api/events/${id}/${path}`).expect(404);
    await request(app).post(`/api/events/${id}/presentation-access`).expect(404);
    current = undefined;
    for (const path of paths) await request(app).get(`/api/events/${id}/${path}`).expect(401);
    await request(app).post(`/api/events/${id}/draw`).expect(401);
  } finally {
    current = user;
  }
});

it('writes a CSV that cannot run formulas', () => {
  const winner = (name: string, externalId: string | null = null): Winner => ({
    drawId: '',
    sequenceNumber: 1,
    participantId: '',
    name,
    externalId,
    prizeId: '',
    prizeName: 'Kitap; "imzalı"',
    drawnAt: '2026-12-23T11:05:09.000Z',
    sharesName: false,
  });
  expect(winnersCsv([winner('Işıl Çağ', '007')])).toBe(
    '\uFEFFSıra;Ödül;Kazanan;Katılımcı No;Çekiliş Zamanı\r\n' +
      '1;"Kitap; ""imzalı""";Işıl Çağ;"=""007""";23.12.2026 14:05:09\r\n',
  );
  // Only digits get the form that keeps them as text in Excel.
  for (const id of ['=007', '007+1', '1"&A1&"', 'TEST-1'])
    expect(winnersCsv([winner('Işıl Çağ', id)])).not.toContain('"=');
  for (const evil of ['=1+1', '+1', '-1', '@SUM(A1)', '\tx', '  =1+1', '\u00a0=1'])
    expect(winnersCsv([winner(evil, evil)])).toContain(`;'${evil};'${evil};`);
  expect(winnersCsv([winner('\r=1')])).toContain(`;"'\r=1";`);
  expect(winnersCsv([winner('=HYPERLINK("x";"y")')])).toContain(`"'=HYPERLINK(""x"";""y"")"`);
  expect(winnersCsv([winner('Ali-Can')])).toContain(';Ali-Can;');
});

it('builds a header-safe file name', () => {
  const header = exportDisposition('Yılbaşı "Çekilişi"\r\nX: 1 (İzmir)');
  expect(header).toBe(
    'attachment; filename="Yilbasi-Cekilisi-X-1-Izmir-sonuclar.csv"; ' +
      "filename*=UTF-8''Y%C4%B1lba%C5%9F%C4%B1%20-%C3%87ekili%C5%9Fi-X-%201%20%28%C4%B0zmir%29-sonuclar.csv",
  );
  expect(exportDisposition('抽選')).toContain('filename="cekilis-sonuclar.csv"');
});

it('anonymizes only finished events and keeps the draws', async () => {
  const id = await seedEvent(t.context, user, { count: 5, quantities: [2], status: 'READY' });
  const { winners, event } = await drawOver(id, 2);
  await expect(anonymizeEvent(t.context.db, id)).rejects.toThrow('Yalnızca');
  await request(app)
    .post(`/api/events/${id}/complete`)
    .send({ revision: event.revision })
    .expect(200);
  expect(await anonymizeEvent(t.context.db, id)).toBe(5);

  const people = await t.context.db.select().from(participants).where(eq(participants.eventId, id));
  for (const person of people) {
    expect(person.displayName).toMatch(/^Silinmiş katılımcı [1-5]$/);
    expect(person.normalizedName).toBe(person.displayName);
    expect(person.externalId).toBeNull();
  }
  const after = (await request(app).get(`/api/events/${id}/results`).expect(200))
    .body as ResultsResponse;
  expect(after.winners.map((w) => w.drawId)).toEqual(winners.map((w) => w.drawId));
  // The permission to touch locked participants ended with that transaction.
  await expect(
    t.pool.query("UPDATE participants SET display_name = 'x' WHERE event_id = $1", [id]),
  ).rejects.toThrow('event is locked');
});
