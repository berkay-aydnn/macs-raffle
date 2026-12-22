import { createHash, randomBytes } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Request } from 'express';
import type { PresentationLink, PresentationState, PresentationWinner, User } from '@macs/shared';
import { LIMITS, maskName } from '@macs/shared';
import type { Context } from '../../context.ts';
import type { Database } from '../../database/client.ts';
import { events, presentationAccess } from '../../database/schema.ts';
import { AppError } from '../../shared/http.ts';
import { randomNames } from '../draws/reel.ts';
import { audit, lockEvent } from '../events/event-access.ts';

const REEL_NAMES = 16;
const RECENT_WINNERS = 12;
/** The closing screen lists everyone; more would not fit a projector anyway. */
const FINAL_WINNERS = 200;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
/** The row behind a link that still works. */
const live = (token: string) =>
  and(
    eq(presentationAccess.tokenHash, hashToken(token)),
    isNull(presentationAccess.revokedAt),
    sql`${presentationAccess.expiresAt} > now()`,
  );

export const bearerToken = (req: Request): string | undefined =>
  /^Bearer ([\w-]{43})$/i.exec(req.get('Authorization') ?? '')?.[1];

export async function findLink(db: Database, token?: string): Promise<string | undefined> {
  if (!token) return;
  const [link] = await db
    .select({ id: presentationAccess.id })
    .from(presentationAccess)
    .where(live(token));
  return link?.id;
}

export async function createPresentationLink(
  context: Context,
  user: User,
  eventId: string,
): Promise<PresentationLink> {
  const token = randomBytes(32).toString('base64url');
  return context.db.transaction(async (tx) => {
    const event = await lockEvent(tx, user, eventId);
    const [access] = await tx
      .insert(presentationAccess)
      .values({
        eventId: event.id,
        tokenHash: hashToken(token),
        expiresAt: sql`now() + interval '24 hours'`,
      })
      .returning();
    await audit(tx, { eventId, actorId: user.id, action: 'presentation.link_created' });
    return {
      path: `/presentation/${event.id}#t=${token}`,
      expiresAt: access!.expiresAt.toISOString(),
    };
  });
}

export async function revokePresentationLinks(
  context: Context,
  user: User,
  eventId: string,
): Promise<void> {
  await context.db.transaction(async (tx) => {
    await lockEvent(tx, user, eventId);
    await tx
      .update(presentationAccess)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(presentationAccess.eventId, eventId), isNull(presentationAccess.revokedAt)));
    await audit(tx, { eventId, actorId: user.id, action: 'presentation.links_revoked' });
  });
}

/** Everything here is public on a projector: each query must filter on reveal_at. */
export async function getPresentationState(
  context: Context,
  eventId: string,
  token: string | undefined,
): Promise<PresentationState> {
  const denied = () =>
    new AppError(
      'UNAUTHENTICATED',
      'Sunum bağlantısı geçersiz veya süresi dolmuş. Yeni bir bağlantı oluşturun.',
    );
  if (!token) throw denied();

  // One snapshot and one now() for all queries, so counters and phase cannot disagree.
  return context.db.transaction(
    async (tx) => {
      const [event] = await tx
        .select({
          name: events.name,
          status: events.status,
          animationMs: events.animationMs,
          soundEnabled: events.soundEnabled,
          maskNames: events.maskNames,
        })
        .from(presentationAccess)
        .innerJoin(events, eq(events.id, presentationAccess.eventId))
        .where(and(live(token), eq(presentationAccess.eventId, eventId)));
      if (!event) throw denied();

      // Sequence numbers follow the lock order; timestamps could tie.
      const latestRequest = (
        await tx.execute<{ id: string; prizeId: string; revealInMs: number }>(sql`
          SELECT r.id, r.prize_id AS "prizeId",
                 greatest(0, ceil(extract(epoch FROM r.reveal_at - now()) * 1000))::int AS "revealInMs"
          FROM draws d JOIN draw_requests r ON r.id = d.request_id
          WHERE d.event_id = ${eventId} ORDER BY d.sequence_number DESC LIMIT 1`)
      ).rows[0];

      const prize = (
        await tx.execute<{ name: string; quantity: number; drawn: number }>(sql`
          SELECT p.name, p.quantity,
                 (SELECT coalesce(sum(r.winner_count), 0)::int FROM draw_requests r
                  WHERE r.event_id = ${eventId} AND r.prize_id = p.id AND r.reveal_at <= now()) AS drawn
          FROM prizes p
          WHERE p.event_id = ${eventId} AND ${latestRequest ? sql`p.id = ${latestRequest.prizeId}` : sql`true`}
          ORDER BY p.draw_order, p.id LIMIT 1`)
      ).rows[0];

      const totals = (
        await tx.execute<{
          participants: number;
          planned: number;
          revealed: number;
          hidden: number;
        }>(sql`
          SELECT (SELECT count(*)::int FROM participants WHERE event_id = ${eventId}) AS participants,
                 (SELECT coalesce(sum(quantity), 0)::int FROM prizes WHERE event_id = ${eventId}) AS planned,
                 coalesce(sum(winner_count) FILTER (WHERE reveal_at <= now()), 0)::int AS revealed,
                 count(*) FILTER (WHERE reveal_at > now())::int AS hidden
          FROM draw_requests WHERE event_id = ${eventId}`)
      ).rows[0]!;

      // An early COMPLETED would announce that the running draw is the last one.
      const status =
        totals.hidden > 0 && (event.status === 'COMPLETED' || event.status === 'ARCHIVED')
          ? 'ACTIVE'
          : event.status;
      const recentLimit =
        status === 'COMPLETED' || status === 'ARCHIVED' ? FINAL_WINNERS : RECENT_WINNERS;

      const { rows: revealed } = await tx.execute<{
        requestId: string;
        sequenceNumber: number;
        name: string;
        externalId: string | null;
        sharesName: boolean;
        prizeName: string;
      }>(sql`
        SELECT w.request_id AS "requestId", w.sequence_number AS "sequenceNumber",
               p.display_name AS name, p.external_participant_id AS "externalId",
               z.name AS "prizeName",
               EXISTS (SELECT 1 FROM participants o WHERE o.event_id = p.event_id
                       AND o.normalized_name = p.normalized_name AND o.id <> p.id) AS "sharesName"
        FROM (SELECT d.* FROM draws d JOIN draw_requests r ON r.id = d.request_id
              WHERE d.event_id = ${eventId} AND r.reveal_at <= now()
              ORDER BY d.sequence_number DESC
              LIMIT ${LIMITS.winnersPerDraw + recentLimit}) w
        JOIN participants p ON p.id = w.participant_id
        JOIN prizes z ON z.id = w.prize_id
        ORDER BY w.sequence_number DESC`);

      const toWinner = (row: (typeof revealed)[number]): PresentationWinner => ({
        sequenceNumber: row.sequenceNumber,
        name: event.maskNames ? maskName(row.name) : row.name,
        // Masking makes different names look alike, so the hint is always useful then.
        hint:
          (row.sharesName || event.maskNames) && row.externalId
            ? [...row.externalId].slice(-3).join('')
            : null,
        prizeName: row.prizeName,
      });
      const latestRevealedId = revealed[0]?.requestId;
      const drawing = latestRequest !== undefined && latestRequest.revealInMs > 0;

      return {
        eventName: event.name,
        status,
        prize: prize ?? null,
        remainingParticipants: totals.participants - totals.revealed,
        totalWinners: totals.revealed,
        plannedWinners: totals.planned,
        animationMs: event.animationMs,
        soundEnabled: event.soundEnabled,
        phase: !latestRequest ? 'idle' : drawing ? 'drawing' : 'result',
        drawKey: latestRequest?.id ?? null,
        revealInMs: latestRequest?.revealInMs ?? 0,
        reelNames: drawing ? (await randomNames(tx, eventId, REEL_NAMES)).map(maskName) : [],
        latest: revealed
          .filter((row) => row.requestId === latestRevealedId)
          .map(toWinner)
          .reverse(),
        recent: revealed
          .filter((row) => row.requestId !== latestRevealedId)
          .slice(0, recentLimit)
          .map(toWinner),
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}
