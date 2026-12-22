import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { sessions, users } from '../src/database/schema.ts';
import { hashPassword } from '../src/modules/auth/password.ts';
import { createPresentationLink } from '../src/modules/presentation/service.ts';
import { createTestContext, seedEvent } from './helpers.ts';

let t: Awaited<ReturnType<typeof createTestContext>>;
const origin = 'http://localhost:5173';
const password = 'integration-test-password';
const credentials = { username: 'organizer', password };
beforeAll(async () => {
  t = await createTestContext();
  await t.context.db
    .insert(users)
    .values({ ...credentials, role: 'organizer', passwordHash: await hashPassword(password) });
});
afterAll(() => t?.close());

it('issues fixed-expiry sessions and removes them on logout', async () => {
  const api = request(createApp(t.context));
  const login = await api
    .post('/api/auth/login')
    .set('Origin', origin)
    .send(credentials)
    .expect(200);
  const cookie = login.get('Set-Cookie')![0]!;
  expect(cookie).toMatch(/^macs_raffle=[A-Za-z0-9_-]{43}; Max-Age=43200; Path=\//);
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('SameSite=Strict');
  const [row] = await t.context.db.select().from(sessions);
  expect(row!.tokenHash).toMatch(/^[a-f0-9]{64}$/);
  expect(cookie).not.toContain(row!.tokenHash);
  await api.get('/api/auth/me').set('Cookie', cookie.split(';')[0]!).expect(200, login.body);
  await api
    .post('/api/auth/logout')
    .set('Origin', origin)
    .set('Cookie', cookie.split(';')[0]!)
    .expect(204);
  await api.get('/api/auth/me').set('Cookie', cookie.split(';')[0]!).expect(200, { user: null });

  const second = await api
    .post('/api/auth/login')
    .set('Origin', origin)
    .send(credentials)
    .expect(200);
  await t.context.db
    .update(sessions)
    .set({ expiresAt: new Date(0) })
    .where(eq(sessions.userId, login.body.user.id as string));
  await api
    .get('/api/auth/me')
    .set('Cookie', second.get('Set-Cookie')![0]!.split(';')[0]!)
    .expect(200, { user: null });
  await api.post('/api/auth/login').set('Origin', origin).send(credentials).expect(200);
  expect(await t.context.db.select().from(sessions)).toHaveLength(1);
});

it('enforces origin and JSON type on unsafe requests', async () => {
  const api = request(createApp(t.context));
  await api.post('/api/auth/login').send(credentials).expect(403);
  await api
    .post('/api/auth/login')
    .set('Origin', 'https://example.com')
    .set('Sec-Fetch-Site', 'same-origin')
    .send(credentials)
    .expect(403);
  await api.post('/api/auth/login').set('Origin', origin).type('text').send('invalid').expect(400);
  const malformed = await api
    .post('/api/auth/login')
    .set('Origin', origin)
    .type('json')
    .send('{')
    .expect(400);
  expect(malformed.body).toMatchObject({
    error: { code: 'VALIDATION' },
    requestId: malformed.get('X-Request-Id'),
  });
  const oversized = await api
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ ...credentials, password: 'x'.repeat(102_400) })
    .expect(413);
  expect(oversized.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  await api.post('/api/auth/logout').set('Sec-Fetch-Site', 'same-origin').expect(204);
  await api
    .get('/api/unknown')
    .expect('Cache-Control', 'no-store')
    .expect('X-Robots-Tag', 'noindex')
    .expect(404);
});

it('goes on after a request that no route answers', async () => {
  const log = vi.spyOn(console, 'log');
  const api = request(createApp(t.context));
  await api.post('/').expect(404);
  // Written after the answer, outside Express: an error there ends the process.
  const line = expect.stringContaining('"method":"POST","path":"/*","status":404') as string;
  await vi.waitFor(() => expect(log).toHaveBeenCalledWith(line));
  log.mockRestore();
});

it('does not read a large import before it knows who sends it', async () => {
  const api = request(createApp(t.context));
  // Two megabytes of broken JSON: the answer tells whether they were read.
  const send = (cookie = '') =>
    api
      .post(`/api/events/${randomUUID()}/participants/import`)
      .set('Origin', origin)
      .set('Cookie', cookie)
      .type('json')
      .send('['.repeat(2_000_000));
  expect((await send().expect(401)).body.error.code).toBe('UNAUTHENTICATED');
  const login = await api
    .post('/api/auth/login')
    .set('Origin', origin)
    .send(credentials)
    .expect(200);
  const refused = await send(login.get('Set-Cookie')![0]!.split(';')[0]!).expect(400);
  expect(refused.body.error.code).toBe('VALIDATION');
});

it('uses a secure host-only cookie and a strict CSP in production', async () => {
  const api = request(
    createApp({
      ...t.context,
      config: {
        ...t.context.config,
        NODE_ENV: 'production',
      },
    }),
  );
  const login = await api
    .post('/api/auth/login')
    .set('Origin', origin)
    .send(credentials)
    .expect(200);
  const cookie = login.get('Set-Cookie')![0]!;
  expect(cookie).toMatch(/^__Host-macs_raffle=/);
  expect(cookie).toContain('Secure');
  expect(cookie).not.toContain('Domain=');
  expect(login.get('Strict-Transport-Security')).toBeDefined();
  expect(login.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
});

it('counts failed logins atomically and applies username and IP limits across apps', async () => {
  const api = request(createApp(t.context));
  const wrong = await api
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ ...credentials, password: 'wrong' })
    .expect(401);
  const fail = () =>
    api
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ ...credentials, username: 'unknown' });
  const failures = await Promise.all(Array.from({ length: 10 }, () => fail()));
  for (const response of failures) {
    expect(response.status).toBe(401);
    expect(response.body.error).toEqual(wrong.body.error);
  }
  await request(createApp(t.context))
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ ...credentials, username: 'unknown' })
    .expect(429);
  await t.pool.query("UPDATE rate_limits SET hits = 50 WHERE key LIKE 'ip:%'");
  await api.post('/api/auth/login').set('Origin', origin).send(credentials).expect(429);
});

it('shares the general limit across app instances', async () => {
  await t.pool.query(
    "UPDATE rate_limits SET hits = 300, window_ends_at = now() + interval '1 minute' WHERE key LIKE 'api:%'",
  );
  const api = request(createApp(t.context));
  const limited = await api.get('/api/auth/me').expect(429);
  expect(limited.body.error.code).toBe('RATE_LIMITED');
  await api.get('/api/presentation/00000000-0000-0000-0000-000000000001').expect(401);
});

it('counts a guess before checking it, so guesses sent together cannot pass the limit', async () => {
  await t.pool.query('DELETE FROM rate_limits');
  const api = request(createApp(t.context));
  const login = (guess: string) =>
    api
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ ...credentials, password: guess });
  // Successful logins do not count.
  for (let i = 0; i < 11; i++) await login(password).expect(200);

  // Ten guesses are held right before their check, then the right password arrives.
  const holder = await t.pool.connect();
  await holder.query('BEGIN; LOCK TABLE users IN ACCESS EXCLUSIVE MODE');
  const guesses = Promise.all(Array.from({ length: 10 }, (_, i) => login(`wrong-${i}`)));
  const held = async () =>
    (
      await t.pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_locks l JOIN pg_database d ON d.oid = l.database
         WHERE d.datname = current_database() AND l.relation = 'users'::regclass AND NOT l.granted`,
      )
    ).rows[0]!.n;
  try {
    await expect.poll(held, { timeout: 5_000 }).toBe(10);
    await login(password).expect(429);
  } finally {
    await holder.query('ROLLBACK');
    holder.release();
  }
  expect((await guesses).map((response) => response.status)).toEqual(Array(10).fill(401));
});

it('keeps strangers on the same address away from the limits of organizers and projectors', async () => {
  await t.pool.query('DELETE FROM rate_limits');
  const api = request(createApp(t.context));
  const login = await api
    .post('/api/auth/login')
    .set('Origin', origin)
    .send(credentials)
    .expect(200);
  const { user } = login.body;
  const id = await seedEvent(t.context, user, { count: 1, quantities: [1] });
  const link = await createPresentationLink(t.context, user, id);
  const me = (cookie = '') => api.get('/api/auth/me').set('Cookie', cookie);
  const screen = (token = '') =>
    api.get(`/api/presentation/${id}`).set('Authorization', `Bearer ${token}`);
  const cookie = login.get('Set-Cookie')![0]!.split(';')[0]!;
  const token = link.path.split('#t=')[1]!;

  await me().expect(200);
  await screen().expect(401);
  await t.pool.query('UPDATE rate_limits SET hits = 5000');
  await me().expect(429);
  await me(`macs_raffle=${'A'.repeat(43)}`).expect(429);
  await screen().expect(429);
  await screen('A'.repeat(43)).expect(429);
  await me(cookie).expect(200);
  await screen(token).expect(200);

  await t.pool.query('UPDATE rate_limits SET hits = 5000');
  await me(cookie).expect(429);
  await screen(token).expect(429);
});
