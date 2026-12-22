import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { LIMITS, type EventStatus } from '@macs/shared';
import {
  createEventSchema,
  registrationSchema,
  revisionSchema,
  updateEventSchema,
} from '@macs/shared/schemas';
import type { Context } from '../../context.ts';
import { events, participants } from '../../database/schema.ts';
import { AppError, parse, requireUser } from '../../shared/http.ts';
import { participantsRouter } from '../participants/router.ts';
import { prizesRouter } from '../prizes/router.ts';
import {
  audit,
  getEventDetail,
  lockEvent,
  requireRevision,
  requireStatus,
  updateEvent,
} from './event-access.ts';

/** 96 random bits. Short, so the QR code stays coarse and scans from a distance. */
const newJoinCode = () => randomBytes(12).toString('base64url');

export function eventsRouter(context: Context): Router {
  const { db } = context;
  const router = Router();
  router.use((req, _res, next) => {
    requireUser(req);
    next();
  });
  router.use('/:id/participants', participantsRouter(context));
  router.use('/:id/prizes', prizesRouter(context));

  router.get('/', async (req, res) => {
    const user = requireUser(req);
    const rows = await db
      .select({
        id: events.id,
        name: events.name,
        status: events.status,
        createdAt: events.createdAt,
        completedAt: events.completedAt,
        participantCount: sql<number>`(SELECT count(*)::int FROM participants p WHERE p.event_id = "events"."id")`,
        winnerCount: sql<number>`(SELECT count(*)::int FROM draws d WHERE d.event_id = "events"."id")`,
        plannedWinners: sql<number>`(SELECT coalesce(sum(p.quantity), 0)::int FROM prizes p WHERE p.event_id = "events"."id")`,
      })
      .from(events)
      .where(user.role === 'admin' ? undefined : eq(events.createdBy, user.id))
      .orderBy(desc(events.createdAt), desc(events.id));
    res.json({ events: rows });
  });

  router.post('/', async (req, res) => {
    const user = requireUser(req);
    const input = parse(createEventSchema, req.body);
    const event = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(events)
        .values({
          ...input,
          animationMs: LIMITS.animationDefaultMs,
          createdBy: user.id,
          joinCode: newJoinCode(),
          registrationOpen: true,
        })
        .returning({ id: events.id });
      await audit(tx, { actorId: user.id, eventId: row!.id, action: 'event.created' });
      return getEventDetail(tx, user, row!.id);
    });
    res.status(201).json({ event });
  });

  router.get('/:id', async (req, res) => {
    const event = await db.transaction(
      (tx) => getEventDetail(tx, requireUser(req), req.params.id),
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
    res.json({ event });
  });

  router.patch('/:id', async (req, res) => {
    const user = requireUser(req);
    const eventId = req.params.id;
    const input = parse(updateEventSchema, req.body);
    const event = await db.transaction(async (tx) => {
      const row = await lockEvent(tx, user, eventId);
      if (input.name !== undefined || input.description !== undefined) {
        requireStatus(row, 'DRAFT', 'READY');
      } else {
        requireStatus(row, 'DRAFT', 'READY', 'ACTIVE');
      }
      await updateEvent(tx, eventId, input);
      await audit(tx, { actorId: user.id, eventId, action: 'event.updated' });
      return getEventDetail(tx, user, eventId);
    });
    res.json({ event });
  });

  router.post('/:id/registration', async (req, res) => {
    const user = requireUser(req);
    const eventId = req.params.id;
    const { open, renewCode } = parse(registrationSchema, req.body);
    const event = await db.transaction(async (tx) => {
      const row = await lockEvent(tx, user, eventId);
      requireStatus(row, 'DRAFT');
      await updateEvent(tx, eventId, {
        registrationOpen: open,
        joinCode: renewCode || !row.joinCode ? newJoinCode() : row.joinCode,
      });
      await audit(tx, {
        actorId: user.id,
        eventId,
        action: open ? 'registration.opened' : 'registration.closed',
        metadata: { renewCode },
      });
      return getEventDetail(tx, user, eventId);
    });
    res.json({ event });
  });

  router.delete('/:id', async (req, res) => {
    const user = requireUser(req);
    const eventId = req.params.id;
    await db.transaction(async (tx) => {
      requireStatus(await lockEvent(tx, user, eventId), 'DRAFT', 'READY');
      await tx.delete(events).where(eq(events.id, eventId));
      await audit(tx, { actorId: user.id, eventId, action: 'event.deleted' });
    });
    res.sendStatus(204);
  });

  const transitions = [
    ['lock', 'DRAFT', 'READY', 'locked'],
    ['unlock', 'READY', 'DRAFT', 'unlocked'],
  ] as const satisfies readonly [string, EventStatus, EventStatus, string][];

  for (const [action, from, status, auditAction] of transitions) {
    router.post(`/:id/${action}`, async (req, res) => {
      const user = requireUser(req);
      const eventId = req.params.id;
      const { revision } = parse(revisionSchema, req.body);
      const event = await db.transaction(async (tx) => {
        const row = await lockEvent(tx, user, eventId);
        requireRevision(row, revision);
        requireStatus(row, from);
        const changes: Partial<typeof events.$inferInsert> = { status };
        if (action === 'lock') {
          const detail = await getEventDetail(tx, user, eventId);
          if (detail.readiness[0]) throw new AppError('NOT_READY', detail.readiness[0].message);
          const people = await tx
            .select({
              id: participants.id,
              externalId: participants.externalId,
              displayName: participants.displayName,
            })
            .from(participants)
            .where(eq(participants.eventId, eventId))
            .orderBy(asc(participants.id));
          const hash = createHash('sha256');
          for (const { id, externalId, displayName } of people) {
            hash.update(JSON.stringify([id, externalId, displayName]) + '\n');
          }
          changes.participantListHash = hash.digest('hex');
        }
        if (action === 'unlock') changes.participantListHash = null;
        await updateEvent(tx, eventId, changes);
        await audit(tx, { actorId: user.id, eventId, action: `event.${auditAction}` });
        return getEventDetail(tx, user, eventId);
      });
      res.json({ event });
    });
  }

  return router;
}
