import { and, asc, eq, sql } from 'drizzle-orm';
import { SAMPLE_PREFIX, type EventDetail, type EventStatus, type User } from '@macs/shared';
import type { Database, Tx } from '../../database/client.ts';
import { auditLogs, events, prizes } from '../../database/schema.ts';
import { AppError } from '../../shared/http.ts';

export type EventRow = typeof events.$inferSelect;
type Queryable = Database | Tx;

const missing = () => new AppError('NOT_FOUND', 'Etkinlik bulunamadı.');

/** Someone else's event is reported as missing, so its existence is not disclosed. */
const visibleTo = (user: User, eventId: string) =>
  user.role === 'admin'
    ? eq(events.id, eventId)
    : and(eq(events.id, eventId), eq(events.createdBy, user.id));

/** Serialises every change to one event. Call it first in each mutating transaction. */
export async function lockEvent(tx: Tx, user: User, eventId: string): Promise<EventRow> {
  const [event] = await tx.select().from(events).where(visibleTo(user, eventId)).for('update');
  if (!event) throw missing();
  return event;
}

export function requireStatus(event: EventRow, ...allowed: EventStatus[]): void {
  if (!allowed.includes(event.status)) {
    throw new AppError(
      'INVALID_STATE',
      'Etkinliğin durumu bu işleme uygun değil. Sayfayı yenileyin.',
    );
  }
}
export function requireRevision(event: EventRow, revision: number): void {
  if (event.revision !== revision) {
    throw new AppError(
      'STALE_REVISION',
      'Etkinlik başka bir sekmede değişti. Güncel hali yüklendi, tekrar deneyin.',
    );
  }
}

/** Applies column changes and bumps the revision once. */
export async function updateEvent(
  tx: Tx,
  eventId: string,
  changes: Partial<typeof events.$inferInsert> = {},
): Promise<void> {
  await tx
    .update(events)
    .set({ ...changes, revision: sql`${events.revision} + 1` })
    .where(eq(events.id, eventId));
}

/** Metadata must not contain participant names. */
export async function audit(
  tx: Tx,
  entry: {
    eventId: string | null;
    actorId: string | null;
    action: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await tx.insert(auditLogs).values(entry);
}

/** Participants whose shared name is unresolved: someone in the group has no ID and is not confirmed. */
export const ambiguousNames = (eventId: string) => sql`
  SELECT normalized_name FROM participants WHERE event_id = ${eventId}
  GROUP BY normalized_name
  HAVING count(*) > 1 AND bool_or(external_participant_id IS NULL AND NOT distinct_confirmed)`;

export async function getEventDetail(
  db: Queryable,
  user: User,
  eventId: string,
): Promise<EventDetail> {
  const [event] = await db.select().from(events).where(visibleTo(user, eventId));
  if (!event) throw missing();
  const counts = await db.execute<{ participants: number; samples: number; ambiguous: number }>(sql`
    SELECT (SELECT count(*)::int FROM participants WHERE event_id = ${eventId}) AS participants,
           (SELECT count(*)::int FROM participants WHERE event_id = ${eventId}
            AND starts_with(external_participant_id, ${SAMPLE_PREFIX})) AS samples,
           (SELECT count(*)::int FROM (${ambiguousNames(eventId)}) g) AS ambiguous`);
  const { participants: participantCount, samples: sampleCount, ambiguous } = counts.rows[0]!;
  const prizeRows = await db
    .select({
      id: prizes.id,
      name: prizes.name,
      quantity: prizes.quantity,
      drawOrder: prizes.drawOrder,
      drawn: sql<number>`(SELECT count(*)::int FROM draws d WHERE d.prize_id = "prizes"."id")`,
    })
    .from(prizes)
    .where(eq(prizes.eventId, eventId))
    .orderBy(asc(prizes.drawOrder), asc(prizes.id));

  const plannedWinners = prizeRows.reduce((sum, prize) => sum + prize.quantity, 0);
  const winnerCount = prizeRows.reduce((sum, prize) => sum + prize.drawn, 0);
  const readiness: EventDetail['readiness'] = [];
  if (event.registrationOpen)
    readiness.push({ code: 'REGISTRATION_OPEN', message: 'QR kaydını kapatın.' });
  if (participantCount === 0)
    readiness.push({ code: 'NO_PARTICIPANTS', message: 'Katılımcı ekleyin.' });
  if (plannedWinners === 0)
    readiness.push({ code: 'NO_PRIZES', message: 'Ödül veya kazanan sayısı belirleyin.' });
  if (ambiguous > 0)
    readiness.push({
      code: 'AMBIGUOUS_NAMES',
      message: `Aynı ada sahip ${ambiguous} kayıt grubunu netleştirin.`,
    });
  if (participantCount > 0 && plannedWinners > participantCount)
    readiness.push({
      code: 'TOO_MANY_WINNERS',
      message: `${plannedWinners} kazanan planlandı ama ${participantCount} katılımcı var.`,
    });

  return {
    id: event.id,
    name: event.name,
    description: event.description,
    status: event.status,
    revision: event.revision,
    animationMs: event.animationMs,
    soundEnabled: event.soundEnabled,
    maskNames: event.maskNames,
    participantListHash: event.participantListHash,
    registrationOpen: event.registrationOpen,
    joinCode: event.joinCode,
    createdAt: event.createdAt.toISOString(),
    startedAt: event.startedAt?.toISOString() ?? null,
    completedAt: event.completedAt?.toISOString() ?? null,
    participantCount,
    winnerCount,
    plannedWinners,
    remainingParticipants: participantCount - winnerCount,
    sampleCount,
    prizes: prizeRows,
    activePrizeId: prizeRows.find((prize) => prize.drawn < prize.quantity)?.id ?? null,
    readiness,
  };
}
