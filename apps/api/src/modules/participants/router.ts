import { Router, type Request, type RequestHandler } from 'express';
import { and, asc, count, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { LIMITS, cleanNumber, cleanText, normalizeName, type ParticipantPage } from '@macs/shared';
import {
  bulkDeleteSchema,
  confirmDistinctSchema,
  importSchema,
  participantQuerySchema,
  participantSchema,
} from '@macs/shared/schemas';
import type { Context } from '../../context.ts';
import type { Tx } from '../../database/client.ts';
import { participants } from '../../database/schema.ts';
import { AppError, parse, requireUser } from '../../shared/http.ts';
import {
  ambiguousNames,
  audit,
  getEventDetail,
  lockEvent,
  requireRevision,
  requireStatus,
  updateEvent,
  type EventRow,
} from '../events/event-access.ts';
import { importParticipants, reopenNames } from './import.ts';

const missing = () => new AppError('NOT_FOUND', 'Katılımcı bulunamadı.');
/** Fingerprint of everyone in the event who has this name. */
const nameGroup = (eventId: string, name: SQL) => sql<string | null>`(
  SELECT md5(string_agg(g.id::text, ',' ORDER BY g.id)) FROM participants g
  WHERE g.event_id = ${eventId} AND g.normalized_name = ${name})`;
const escapeLike = (value: string) => value.replace(/[\\%_]/gu, '\\$&');

function participantInput(body: unknown) {
  const input = parse(participantSchema, body);
  const displayName = cleanText(input.name);
  const externalId = cleanNumber(input.externalId ?? '') || null;
  if (!displayName || displayName.includes('\0') || externalId?.includes('\0')) {
    throw new AppError('VALIDATION', 'Ad veya numara geçersiz.');
  }
  return { displayName, externalId, normalizedName: normalizeName(displayName) };
}

/** The unique index refuses it as well, but cannot say whose number it is. */
async function requireFreeNumber(
  tx: Tx,
  eventId: string,
  externalId: string | null,
  self?: string,
): Promise<void> {
  if (externalId === null) return;
  const [owner] = await tx
    .select({ id: participants.id, name: participants.displayName })
    .from(participants)
    .where(and(eq(participants.eventId, eventId), eq(participants.externalId, externalId)));
  if (owner && owner.id !== self)
    throw new AppError('CONFLICT', 'Bu numarayla zaten kayıt var.', {
      externalId: `Bu numara “${owner.name}” adına kayıtlı.`,
    });
}

export function participantsRouter({ db }: Context): Router {
  const router = Router({ mergeParams: true });

  router.get<{ id: string }>('/', async (req, res) => {
    const eventId = String(req.params.id);
    const user = requireUser(req);
    const { q, filter, page, pageSize } = parse(participantQuerySchema, req.query);
    const result: ParticipantPage = await db.transaction(
      async (tx) => {
        const event = await getEventDetail(tx, user, eventId);
        const ambiguous = sql<boolean>`${participants.normalizedName} IN (${ambiguousNames(eventId)})`;
        const eventScope = eq(participants.eventId, eventId);
        const condition = and(
          eventScope,
          filter === 'issues' ? ambiguous : undefined,
          q
            ? sql`(${participants.normalizedName} LIKE ${`%${escapeLike(normalizeName(q))}%`}
                   OR ${participants.externalId} LIKE ${`%${escapeLike(q)}%`})`
            : undefined,
        );
        const [totals] = await tx.select({ total: count() }).from(participants).where(condition);
        const [counts] = await tx
          .select({
            issues: sql<number>`count(*) FILTER (WHERE ${ambiguous})::int`,
          })
          .from(participants)
          .where(eventScope);
        const items = await tx
          .select({
            id: participants.id,
            name: participants.displayName,
            normalizedName: participants.normalizedName,
            externalId: participants.externalId,
            ambiguous,
            group: sql<
              string | null
            >`CASE WHEN ${ambiguous} THEN ${nameGroup(eventId, sql`"participants"."normalized_name"`)} END`,
            viaQr: sql<boolean>`${participants.deviceHash} IS NOT NULL`,
          })
          .from(participants)
          .where(condition)
          .orderBy(asc(participants.createdAt), asc(participants.id))
          .limit(pageSize)
          .offset(Math.min(LIMITS.participantsPerEvent, (page - 1) * pageSize));
        return {
          items,
          total: totals!.total,
          page,
          pageSize,
          counts: {
            all: event.participantCount,
            issues: counts!.issues,
          },
        };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
    res.json(result);
  });

  function mutate(
    action: string,
    change: (tx: Tx, event: EventRow, req: Request) => Promise<Record<string, unknown>>,
    status = 200,
  ): RequestHandler {
    return async (req, res) => {
      const eventId = String(req.params.id);
      const user = requireUser(req);
      const event = await db.transaction(async (tx) => {
        const event = await lockEvent(tx, user, eventId);
        requireStatus(event, 'DRAFT');
        const metadata = await change(tx, event, req);
        await updateEvent(tx, eventId);
        await audit(tx, { eventId, actorId: user.id, action, metadata });
        return getEventDetail(tx, user, eventId);
      });
      res.status(status).json({ event });
    };
  }

  router.post(
    '/',
    mutate(
      'participant.created',
      async (tx, { id: eventId }, req) => {
        const input = participantInput(req.body);
        const [row] = await tx
          .select({ total: count() })
          .from(participants)
          .where(eq(participants.eventId, eventId));
        if (row!.total >= LIMITS.participantsPerEvent)
          throw new AppError('CONFLICT', 'Katılımcı sınırına ulaşıldı.');
        await requireFreeNumber(tx, eventId, input.externalId);
        await reopenNames(tx, eventId, [input.normalizedName]);
        await tx.insert(participants).values({ eventId, ...input });
        return {};
      },
      201,
    ),
  );

  router.post<{ id: string }>('/import', async (req, res) => {
    const user = requireUser(req);
    const eventId = String(req.params.id);
    const { text, dryRun } = parse(importSchema, req.body);
    if (Buffer.byteLength(text) > LIMITS.importBytes)
      throw new AppError('PAYLOAD_TOO_LARGE', 'İçe aktarma metni çok büyük.');
    const report = await db.transaction(async (tx) => {
      requireStatus(await lockEvent(tx, user, eventId), 'DRAFT');
      const report = await importParticipants(tx, eventId, text, dryRun);
      if (!dryRun) {
        await updateEvent(tx, eventId);
        await audit(tx, {
          eventId,
          actorId: user.id,
          action: 'participants.imported',
          metadata: {
            added: report.added,
            duplicates: report.duplicates.length,
            errors: report.errors.length,
          },
        });
      }
      return report;
    });
    res.json(report);
  });

  router.post(
    '/bulk-delete',
    mutate('participants.deleted', async (tx, event, req) => {
      const input = parse(bulkDeleteSchema, req.body);
      const eventId = event.id;
      if ('all' in input) requireRevision(event, input.revision);
      const scope = eq(participants.eventId, eventId);
      const ids =
        'ids' in input ? [...new Set(input.ids.map((id) => id.toLowerCase()))] : undefined;
      const result = await tx
        .delete(participants)
        .where(ids ? and(scope, inArray(participants.id, ids)) : scope);
      if (ids && result.rowCount !== ids.length) throw missing();
      return { count: result.rowCount };
    }),
  );

  router.post(
    '/confirm-distinct',
    mutate('participants.distinct_confirmed', async (tx, event, req) => {
      const { normalizedName, group } = parse(confirmDistinctSchema, req.body);
      const { rows } = await tx.execute<{ now: string | null }>(
        sql`SELECT ${nameGroup(event.id, sql`${normalizedName}`)} AS now`,
      );
      if (!rows[0]!.now) throw missing();
      if (rows[0]!.now !== group)
        throw new AppError(
          'STALE_REVISION',
          'Bu ada sahip kişiler değişti. Güncel listeye bakıp yeniden onaylayın.',
        );
      const result = await tx
        .update(participants)
        .set({ distinctConfirmed: true })
        .where(
          and(eq(participants.eventId, event.id), eq(participants.normalizedName, normalizedName)),
        );
      if (!result.rowCount) throw missing();
      return { count: result.rowCount };
    }),
  );

  router.patch(
    '/:participantId',
    mutate('participant.updated', async (tx, { id: eventId }, req) => {
      const input = participantInput(req.body);
      const target = and(
        eq(participants.eventId, eventId),
        eq(participants.id, String(req.params.participantId)),
      );
      const [current] = await tx
        .select({ id: participants.id, normalizedName: participants.normalizedName })
        .from(participants)
        .where(target);
      if (!current) throw missing();
      await requireFreeNumber(tx, eventId, input.externalId, current.id);
      const renamed = current.normalizedName !== input.normalizedName;
      if (renamed) await reopenNames(tx, eventId, [input.normalizedName]);
      await tx
        .update(participants)
        .set(renamed ? { ...input, distinctConfirmed: false } : input)
        .where(target);
      return {};
    }),
  );

  router.delete(
    '/:participantId',
    mutate('participant.deleted', async (tx, { id: eventId }, req) => {
      const result = await tx
        .delete(participants)
        .where(
          and(
            eq(participants.eventId, eventId),
            eq(participants.id, String(req.params.participantId)),
          ),
        );
      if (!result.rowCount) throw missing();
      return {};
    }),
  );

  return router;
}
