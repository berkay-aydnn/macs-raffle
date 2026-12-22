import { z } from 'zod';
import { LIMITS, STUDENT_NO, cleanNumber } from './index.ts';

const name = z.string().trim().min(1, 'Bu alan boş bırakılamaz.').max(LIMITS.nameLength);
const revision = z.number().int().nonnegative();

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
});
export const createEventSchema = z.object({
  name,
  description: z.string().trim().max(1000).default(''),
});
export const updateEventSchema = z
  .object({
    name,
    description: z.string().trim().max(1000),
    animationMs: z.number().int().min(LIMITS.animationMinMs).max(LIMITS.animationMaxMs),
    soundEnabled: z.boolean(),
    maskNames: z.boolean(),
  })
  .partial();
export const participantSchema = z.object({
  name,
  externalId: z.string().trim().max(LIMITS.externalIdLength).nullish(),
});
/** What people type on their own phone. Shown on the projector, so letters only. */
export const joinSchema = z.object({
  name: name.regex(
    /^\s*\p{L}[\p{L}\p{M}.'’-]*(?:\s+\p{L}[\p{L}\p{M}.'’-]*)+\s*$/u,
    'Adınızı ve soyadınızı yazın.',
  ),
  /** Null for guests who are not students. */
  studentNo: z
    .string()
    .transform(cleanNumber)
    .pipe(z.string().regex(STUDENT_NO, 'Öğrenci numaranızı rakamlarla yazın.'))
    .nullable(),
});
export const registrationSchema = z.object({
  open: z.boolean(),
  /** Makes printed copies of the old code useless. */
  renewCode: z.boolean().default(false),
});
export const importSchema = z.object({ text: z.string(), dryRun: z.boolean().default(false) });
/** The revision proves that the caller has seen the list as it is now. */
export const bulkDeleteSchema = z.union([
  z.object({ all: z.literal(true), revision }),
  z.object({ ids: z.array(z.uuid()).min(1).max(LIMITS.participantsPerEvent) }),
]);
/** `group` proves that the caller has seen everyone who has this name; others may keep registering. */
export const confirmDistinctSchema = z.object({
  normalizedName: z.string().min(1).max(200),
  group: z.string().min(1).max(64),
});
export const participantQuerySchema = z.object({
  q: z.string().trim().max(120).default(''),
  filter: z.enum(['all', 'issues']).default('all'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
/** quantity is both the number of units and the number of winners of a prize. */
export const prizeSchema = z.object({
  name,
  quantity: z.number().int().min(1).max(LIMITS.participantsPerEvent),
});
export const prizeOrderSchema = z.object({
  prizeIds: z.array(z.uuid()).max(LIMITS.prizesPerEvent),
});
export const revisionSchema = z.object({ revision });
/** Sent with a mandatory `Idempotency-Key: <uuid>` header. */
export const drawSchema = z.object({
  revision,
  prizeId: z.uuid(),
  count: z.number().int().min(1).max(LIMITS.winnersPerDraw),
});
