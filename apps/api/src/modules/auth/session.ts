import { createHmac } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Request, RequestHandler } from 'express';
import type { Context } from '../../context.ts';
import { sessions, users } from '../../database/schema.ts';

export const SESSION_MS = 12 * 60 * 60 * 1000;

export function sessionCookie(context: Context) {
  const secure = context.config.NODE_ENV === 'production';
  return {
    name: secure ? '__Host-macs_raffle' : 'macs_raffle',
    options: { secure, httpOnly: true, sameSite: 'strict' as const, path: '/' },
  };
}

export const hashToken = (context: Context, token: string) =>
  createHmac('sha256', context.config.SESSION_SECRET).update(token).digest('hex');

/** A 32-byte random token from a cookie we set, or undefined. */
export function readCookie(req: Request, name: string): string | undefined {
  const prefix = name + '=';
  const cookie = req.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  const token = cookie?.slice(prefix.length);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}

export function sessionHash(context: Context, req: Request): string | undefined {
  const token = readCookie(req, sessionCookie(context).name);
  return token && hashToken(context, token);
}

export function loadSession(context: Context): RequestHandler {
  return async (req, _res, next) => {
    const hash = sessionHash(context, req);
    if (hash) {
      const [user] = await context.db
        .select({ id: users.id, username: users.username, role: users.role })
        .from(sessions)
        .innerJoin(users, eq(sessions.userId, users.id))
        .where(and(eq(sessions.tokenHash, hash), gt(sessions.expiresAt, sql`now()`)));
      if (user) req.user = user;
    }
    next();
  };
}
