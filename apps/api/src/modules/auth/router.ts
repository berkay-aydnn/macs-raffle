import { randomBytes } from 'node:crypto';
import { eq, inArray, lte, sql } from 'drizzle-orm';
import { Router } from 'express';
import { loginSchema } from '@macs/shared/schemas';
import type { Context } from '../../context.ts';
import { rateLimits, sessions, users } from '../../database/schema.ts';
import { AppError, parse } from '../../shared/http.ts';
import { verifyPassword } from './password.ts';
import { incrementLimits } from './rate-store.ts';
import { hashToken, SESSION_MS, sessionCookie, sessionHash } from './session.ts';

const limited = () =>
  new AppError('RATE_LIMITED', 'Çok fazla giriş denemesi yaptınız. Daha sonra tekrar deneyin.');
const invalid = () => new AppError('UNAUTHENTICATED', 'Kullanıcı adı veya şifre yanlış.');

export function authRouter(context: Context): Router {
  const router = Router();
  const { db } = context;
  const cookie = sessionCookie(context);

  router.post('/login', async (req, res) => {
    const { username, password } = parse(loginSchema, req.body);
    const ipKey = `ip:${req.ip}`;
    const userKey = `user:${JSON.stringify([req.ip, username])}`;
    const current = await db.execute(sql`
      SELECT 1 FROM rate_limits WHERE window_ends_at > now()
        AND ((key = ${ipKey} AND hits >= 50) OR (key = ${userKey} AND hits >= 10))`);
    if (current.rows.length) throw limited();
    // Counted before the slow check, or guesses sent together would all pass; given back on success.
    const counters = await incrementLimits(db, [ipKey, userKey], 15 * 60_000);
    if (counters.some((row) => row.hits > (row.key === ipKey ? 50 : 10))) throw limited();

    const [account] = await db.select().from(users).where(eq(users.username, username));
    if (!(await verifyPassword(password, account?.passwordHash)) || !account) throw invalid();

    const token = randomBytes(32).toString('base64url');
    const user = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(users).where(eq(users.id, account.id)).for('update');
      if (!current || current.passwordHash !== account.passwordHash) throw invalid();
      await tx.delete(sessions).where(lte(sessions.expiresAt, sql`now()`));
      await tx.delete(rateLimits).where(lte(rateLimits.windowEndsAt, sql`now()`));
      await tx
        .update(rateLimits)
        .set({ hits: sql`greatest(${rateLimits.hits} - 1, 0)` })
        .where(inArray(rateLimits.key, [ipKey, userKey]));
      await tx.insert(sessions).values({
        tokenHash: hashToken(context, token),
        userId: current.id,
        expiresAt: new Date(Date.now() + SESSION_MS),
      });
      return { id: current.id, username: current.username, role: current.role };
    });
    res.cookie(cookie.name, token, { ...cookie.options, maxAge: SESSION_MS }).json({ user });
  });

  router.get('/me', (req, res) => {
    res.json({ user: req.user ?? null });
  });

  router.post('/logout', async (req, res) => {
    const hash = sessionHash(context, req);
    if (hash) await db.delete(sessions).where(eq(sessions.tokenHash, hash));
    res.clearCookie(cookie.name, cookie.options).sendStatus(204);
  });
  return router;
}
