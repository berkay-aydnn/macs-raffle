import type { Request } from 'express';
import type { z } from 'zod';
import type { ErrorCode, User } from '@macs/shared';

const STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  STALE_REVISION: 409,
  INVALID_STATE: 409,
  NOT_READY: 409,
  PRIZE_EXHAUSTED: 409,
  POOL_EXHAUSTED: 409,
  DRAW_PENDING: 409,
  IDEMPOTENCY_MISMATCH: 409,
  RATE_LIMITED: 429,
  PAYLOAD_TOO_LARGE: 413,
  INTERNAL: 500,
};

/** Expected failure. The Turkish message is shown to the user as is. */
export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.status = STATUS[code];
  }
}

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
  throw new AppError('VALIDATION', 'Gönderilen bilgileri kontrol edin.', fields);
}

declare module 'express-serve-static-core' {
  interface Request {
    id: string;
    user?: User;
  }
}

export function requireUser(req: Request): User {
  if (!req.user) throw new AppError('UNAUTHENTICATED', 'Bu işlem için giriş yapın.');
  return req.user;
}
