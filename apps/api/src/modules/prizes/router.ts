import { Router, type Request, type RequestHandler } from 'express';
import { and, count, eq, max, sql } from 'drizzle-orm';
import { LIMITS } from '@macs/shared';
import { prizeOrderSchema, prizeSchema } from '@macs/shared/schemas';
import type { Context } from '../../context.ts';
import type { Tx } from '../../database/client.ts';
import { prizes } from '../../database/schema.ts';
import { AppError, parse, requireUser } from '../../shared/http.ts';
import {
  audit,
  getEventDetail,
  lockEvent,
  requireStatus,
  updateEvent,
} from '../events/event-access.ts';

const missing = () => new AppError('NOT_FOUND', 'Ödül bulunamadı.');

export function prizesRouter({ db }: Context): Router {
  const router = Router({ mergeParams: true });

  function mutate(
    action: string,
    change: (tx: Tx, eventId: string, req: Request) => Promise<void>,
    status = 200,
  ): RequestHandler {
    return async (req, res) => {
      const eventId = String(req.params.id);
      const user = requireUser(req);
      const event = await db.transaction(async (tx) => {
        requireStatus(await lockEvent(tx, user, eventId), 'DRAFT');
        await change(tx, eventId, req);
        await updateEvent(tx, eventId);
        await audit(tx, { eventId, actorId: user.id, action });
        return getEventDetail(tx, user, eventId);
      });
      res.status(status).json({ event });
    };
  }

  router.post(
    '/',
    mutate(
      'prize.created',
      async (tx, eventId, req) => {
        const input = parse(prizeSchema, req.body);
        const [row] = await tx
          .select({ total: count(), last: max(prizes.drawOrder) })
          .from(prizes)
          .where(eq(prizes.eventId, eventId));
        if (row!.total >= LIMITS.prizesPerEvent)
          throw new AppError('CONFLICT', 'Ödül sınırına ulaşıldı.');
        await tx.insert(prizes).values({ ...input, eventId, drawOrder: (row!.last ?? -1) + 1 });
      },
      201,
    ),
  );

  router.put(
    '/order',
    mutate('prizes.reordered', async (tx, eventId, req) => {
      const { prizeIds } = parse(prizeOrderSchema, req.body);
      const ids = prizeIds.map((id) => id.toLowerCase());
      const scope = eq(prizes.eventId, eventId);
      const existing = await tx.select({ id: prizes.id }).from(prizes).where(scope);
      const present = new Set(existing.map((row) => row.id));
      if (new Set(ids).size !== ids.length)
        throw new AppError('VALIDATION', 'Sıralama her ödülü bir kez içermelidir.');
      if (ids.length !== present.size || ids.some((id) => !present.has(id)))
        throw new AppError(
          'STALE_REVISION',
          'Ödüller başka bir sekmede değişti. Güncel hali yüklendi, tekrar deneyin.',
        );
      if (ids.length) {
        const positions = sql.join(
          ids.map((id, position) => sql`WHEN ${id}::uuid THEN ${position}::int`),
          sql` `,
        );
        await tx
          .update(prizes)
          .set({ drawOrder: sql`CASE ${prizes.id} ${positions} END` })
          .where(scope);
      }
    }),
  );

  router.patch(
    '/:prizeId',
    mutate('prize.updated', async (tx, eventId, req) => {
      const input = parse(prizeSchema, req.body);
      const result = await tx
        .update(prizes)
        .set(input)
        .where(and(eq(prizes.eventId, eventId), eq(prizes.id, String(req.params.prizeId))));
      if (!result.rowCount) throw missing();
    }),
  );

  router.delete(
    '/:prizeId',
    mutate('prize.deleted', async (tx, eventId, req) => {
      const result = await tx
        .delete(prizes)
        .where(and(eq(prizes.eventId, eventId), eq(prizes.id, String(req.params.prizeId))));
      if (!result.rowCount) throw missing();
    }),
  );

  return router;
}
