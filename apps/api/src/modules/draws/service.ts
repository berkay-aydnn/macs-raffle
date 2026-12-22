import { createHash } from 'node:crypto';
import { and, asc, desc, eq, notExists, sql } from 'drizzle-orm';
import { z } from 'zod';
import type {
  AuditEntry,
  DrawResponse,
  EventDetail,
  ResultsResponse,
  User,
  Winner,
} from '@macs/shared';
import type { Context } from '../../context.ts';
import type { Database, Tx } from '../../database/client.ts';
import {
  auditLogs,
  drawRequests,
  draws,
  participants,
  prizes,
  users,
} from '../../database/schema.ts';
import { AppError } from '../../shared/http.ts';
import {
  audit,
  getEventDetail,
  lockEvent,
  requireRevision,
  requireStatus,
  updateEvent,
} from '../events/event-access.ts';
import { ALGORITHM_VERSION, pickWinners } from './pick.ts';
import { randomNames } from './reel.ts';

const REEL_NAMES = 24;
const AUDIT_LIMIT = 1000;

export interface DrawInput {
  revision: number;
  prizeId: string;
  count: number;
}

/** Database clock, as instances may differ. Not now(), which is frozen before any wait for the lock. */
async function databaseTime(tx: Tx): Promise<Date> {
  const { rows } = await tx.execute<{ ms: number }>(
    sql`SELECT (extract(epoch FROM clock_timestamp()) * 1000)::float8 AS ms`,
  );
  return new Date(rows[0]!.ms);
}

export async function draw(
  context: Context,
  user: User,
  eventId: string,
  idempotencyKey: string | undefined,
  input: DrawInput,
): Promise<DrawResponse> {
  const parsedKey = z.uuid().safeParse(idempotencyKey);
  if (!parsedKey.success)
    throw new AppError('VALIDATION', 'Idempotency-Key başlığı eksik veya geçersiz.');
  const key = parsedKey.data.toLowerCase();
  const prizeId = input.prizeId.toLowerCase();
  const { count } = input;

  return context.db.transaction(
    async (tx) => {
      const event = await lockEvent(tx, user, eventId);

      // Before the status and revision checks, so a retry always recovers its result.
      const [stored] = await tx
        .select()
        .from(drawRequests)
        .where(and(eq(drawRequests.eventId, eventId), eq(drawRequests.idempotencyKey, key)));
      if (stored) {
        if (stored.prizeId !== prizeId || stored.winnerCount !== count)
          throw new AppError(
            'IDEMPOTENCY_MISMATCH',
            'Bu çekiliş isteği farklı bilgilerle zaten işlendi. Sayfayı yenileyin.',
          );
        return drawResponse(tx, user, eventId, stored.id, true);
      }

      requireStatus(event, 'READY', 'ACTIVE');
      requireRevision(event, input.revision);

      const before = await getEventDetail(tx, user, eventId);
      const prize = before.prizes.find((candidate) => candidate.id === prizeId);
      if (before.activePrizeId === null || (prize && prize.drawn >= prize.quantity))
        throw new AppError('PRIZE_EXHAUSTED', 'Bu ödülün tüm kazananları çekildi.');
      if (!prize || prize.id !== before.activePrizeId)
        throw new AppError('INVALID_STATE', 'Sıradaki ödül bu değil. Sayfayı yenileyin.');
      const capacity = prize.quantity - prize.drawn;
      if (count > capacity)
        throw new AppError(
          'PRIZE_EXHAUSTED',
          `Bu ödül için en fazla ${capacity} kazanan daha çekilebilir.`,
        );

      const eligible = await tx
        .select({ id: participants.id })
        .from(participants)
        .where(
          and(
            eq(participants.eventId, eventId),
            notExists(
              tx
                .select({ one: sql`1` })
                .from(draws)
                .where(and(eq(draws.eventId, eventId), eq(draws.participantId, participants.id))),
            ),
          ),
        )
        .orderBy(asc(participants.id));
      if (eligible.length < count)
        throw new AppError(
          'POOL_EXHAUSTED',
          `Çekilişe katılabilecek ${eligible.length} kişi kaldı.`,
        );
      // Otherwise the projector would jump over a winner nobody has seen yet.
      const [unrevealed] = await tx
        .select({ id: drawRequests.id })
        .from(drawRequests)
        .where(
          and(eq(drawRequests.eventId, eventId), sql`${drawRequests.revealAt} > clock_timestamp()`),
        )
        .limit(1);
      if (unrevealed)
        throw new AppError(
          'DRAW_PENDING',
          'Önceki çekilişin sonucu henüz açıklanmadı. Birkaç saniye sonra tekrar deneyin.',
        );
      const picks = pickWinners(
        eligible.map((row) => row.id),
        count,
        context.randomIndex,
      );

      const drawnAt = await databaseTime(tx);
      await updateEvent(
        tx,
        eventId,
        event.status === 'READY' ? { status: 'ACTIVE', startedAt: drawnAt } : {},
      );
      const [request] = await tx
        .insert(drawRequests)
        .values({
          eventId,
          prizeId,
          idempotencyKey: key,
          winnerCount: count,
          operatorId: user.id,
          createdAt: drawnAt,
          revealAt: new Date(drawnAt.getTime() + event.animationMs),
        })
        .returning();
      const inserted = await tx
        .insert(draws)
        .values(
          picks.map((pick, i) => ({
            eventId,
            requestId: request!.id,
            participantId: pick.participantId,
            prizeId,
            sequenceNumber: before.winnerCount + i + 1,
            operatorId: user.id,
            eligibleCount: pick.eligibleCount,
            algorithmVersion: ALGORITHM_VERSION,
            createdAt: drawnAt,
          })),
        )
        .returning({ id: draws.id });
      await audit(tx, {
        eventId,
        actorId: user.id,
        action: 'draw.completed',
        metadata: {
          requestId: request!.id,
          prizeId,
          drawIds: inserted.map((row) => row.id),
          participantIds: picks.map((pick) => pick.participantId),
          sequenceNumbers: picks.map((_, i) => before.winnerCount + i + 1),
          eligibleCount: eligible.length,
          algorithmVersion: ALGORITHM_VERSION,
          idempotencyKeySha256: createHash('sha256').update(key).digest('hex'),
        },
      });
      return drawResponse(tx, user, eventId, request!.id, false);
    },
    // Statements after the lock must see what the previous lock holder committed.
    { isolationLevel: 'read committed' },
  );
}

async function drawResponse(
  tx: Tx,
  user: User,
  eventId: string,
  requestId: string,
  replayed: boolean,
): Promise<DrawResponse> {
  const [timing] = await tx
    .select({
      revealInMs: sql<number>`greatest(0, ceil(extract(epoch FROM ${drawRequests.revealAt} - clock_timestamp()) * 1000))::int`,
    })
    .from(drawRequests)
    .where(eq(drawRequests.id, requestId));
  return {
    requestId,
    winners: await loadWinners(tx, eventId, requestId),
    reelNames: await randomNames(tx, eventId, REEL_NAMES),
    revealInMs: timing!.revealInMs,
    replayed,
    event: await getEventDetail(tx, user, eventId),
  };
}

async function loadWinners(
  db: Database | Tx,
  eventId: string,
  requestId?: string,
): Promise<Winner[]> {
  const rows = await db
    .select({
      drawId: draws.id,
      sequenceNumber: draws.sequenceNumber,
      participantId: draws.participantId,
      name: participants.displayName,
      externalId: participants.externalId,
      prizeId: draws.prizeId,
      prizeName: prizes.name,
      drawnAt: draws.createdAt,
      sharesName: sql<boolean>`EXISTS (SELECT 1 FROM participants o WHERE o.event_id = ${eventId}
        AND o.normalized_name = "participants"."normalized_name" AND o.id <> "participants"."id")`,
    })
    .from(draws)
    .innerJoin(participants, eq(participants.id, draws.participantId))
    .innerJoin(prizes, eq(prizes.id, draws.prizeId))
    .where(and(eq(draws.eventId, eventId), requestId ? eq(draws.requestId, requestId) : undefined))
    .orderBy(asc(draws.sequenceNumber));
  return rows.map((row) => ({ ...row, drawnAt: row.drawnAt.toISOString() }));
}

/** Presentation timing only, so the revision stays as it is. */
export async function reveal(
  context: Context,
  user: User,
  eventId: string,
  requestId: string,
): Promise<void> {
  await context.db.transaction(async (tx) => {
    await lockEvent(tx, user, eventId);
    const updated = await tx
      .update(drawRequests)
      .set({ revealAt: sql`least(${drawRequests.revealAt}, now())` })
      .where(and(eq(drawRequests.eventId, eventId), eq(drawRequests.id, requestId)))
      .returning({ id: drawRequests.id });
    if (updated.length === 0) throw new AppError('NOT_FOUND', 'Çekiliş bulunamadı.');
  });
}

export async function completeEvent(
  context: Context,
  user: User,
  eventId: string,
  revision: number,
): Promise<EventDetail> {
  return context.db.transaction(async (tx) => {
    const event = await lockEvent(tx, user, eventId);
    requireStatus(event, 'ACTIVE');
    requireRevision(event, revision);
    await updateEvent(tx, eventId, { status: 'COMPLETED', completedAt: await databaseTime(tx) });
    await audit(tx, { eventId, actorId: user.id, action: 'event.completed' });
    return getEventDetail(tx, user, eventId);
  });
}

export async function archiveEvent(
  context: Context,
  user: User,
  eventId: string,
  revision: number,
): Promise<EventDetail> {
  return context.db.transaction(async (tx) => {
    const event = await lockEvent(tx, user, eventId);
    requireStatus(event, 'COMPLETED');
    requireRevision(event, revision);
    await updateEvent(tx, eventId, { status: 'ARCHIVED' });
    await audit(tx, { eventId, actorId: user.id, action: 'event.archived' });
    return getEventDetail(tx, user, eventId);
  });
}

export async function getResults(
  context: Context,
  user: User,
  eventId: string,
): Promise<ResultsResponse> {
  // One snapshot, so the event, its winners and the pending draw always belong together.
  return context.db.transaction(
    async (tx) => {
      const event = await getEventDetail(tx, user, eventId);
      const [pending] = await tx
        .select({ id: drawRequests.id })
        .from(draws)
        .innerJoin(drawRequests, eq(drawRequests.id, draws.requestId))
        .where(and(eq(draws.eventId, eventId), sql`${drawRequests.revealAt} > now()`))
        .orderBy(desc(draws.sequenceNumber))
        .limit(1);
      return {
        event,
        winners: await loadWinners(tx, eventId),
        pendingRequestId: pending?.id ?? null,
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}

/** Newest first, at most AUDIT_LIMIT entries. */
export async function getAudit(
  context: Context,
  user: User,
  eventId: string,
): Promise<AuditEntry[]> {
  await getEventDetail(context.db, user, eventId); // access check
  const rows = await context.db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      actor: users.username,
      metadata: auditLogs.metadata,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorId))
    .where(eq(auditLogs.eventId, eventId))
    .orderBy(desc(auditLogs.id))
    .limit(AUDIT_LIMIT);
  return rows.map((row) => ({
    ...row,
    id: row.id.toString(),
    createdAt: row.createdAt.toISOString(),
  }));
}
