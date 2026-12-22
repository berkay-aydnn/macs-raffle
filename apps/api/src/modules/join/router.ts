import { randomBytes } from 'node:crypto';
import { and, count, eq } from 'drizzle-orm';
import { Router, type Request, type Response } from 'express';
import { LIMITS, cleanText, normalizeName, type JoinState } from '@macs/shared';
import { joinSchema } from '@macs/shared/schemas';
import type { Context } from '../../context.ts';
import type { Database, Tx } from '../../database/client.ts';
import { events, participants } from '../../database/schema.ts';
import { AppError, parse } from '../../shared/http.ts';
import { hashToken, readCookie } from '../auth/session.ts';
import { audit, updateEvent, type EventRow } from '../events/event-access.ts';
import { reopenNames } from '../participants/import.ts';

const DEVICE_MS = 7 * 24 * 60 * 60 * 1000;

/** Public registration through the QR code. The code in the address is the only way in. */
export function joinRouter(context: Context): Router {
  const router = Router();
  const secure = context.config.NODE_ENV === 'production';
  const cookie = secure ? '__Host-macs_device' : 'macs_device';

  /** Set when the form opens, so a repeated submit is recognised even if the answer got lost. */
  function deviceHash(req: Request, res: Response): { device: string; known: boolean } {
    let token = readCookie(req, cookie);
    const known = token !== undefined;
    if (!token) {
      token = randomBytes(32).toString('base64url');
      res.cookie(cookie, token, {
        secure,
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: DEVICE_MS,
      });
    }
    return { device: hashToken(context, `device:${token}`), known };
  }

  async function registered(db: Database | Tx, eventId: string, device: string) {
    const [row] = await db
      .select({ name: participants.displayName })
      .from(participants)
      .where(and(eq(participants.eventId, eventId), eq(participants.deviceHash, device)));
    return row ?? null;
  }
  const formOf = ({ name, status, registrationOpen }: EventRow) => ({
    eventName: name,
    open: status === 'DRAFT' && registrationOpen,
    ended: status !== 'DRAFT',
  });
  const unknown = () =>
    new AppError('NOT_FOUND', 'Bu QR kodu geçerli değil. Girişteki güncel kodu okutun.');

  router.get('/:code', async (req, res) => {
    const [event] = await context.db
      .select()
      .from(events)
      .where(eq(events.joinCode, req.params.code));
    if (!event) throw unknown();
    const state: JoinState = {
      ...formOf(event),
      me: await registered(context.db, event.id, deviceHash(req, res).device),
    };
    res.json(state);
  });

  router.post('/:code', async (req, res) => {
    const input = parse(joinSchema, req.body);
    const name = cleanText(input.name);
    const { device, known } = deviceHash(req, res);
    const state = await context.db.transaction(async (tx): Promise<JoinState> => {
      const [event] = await tx
        .select()
        .from(events)
        .where(eq(events.joinCode, req.params.code))
        .for('update');
      if (!event) throw unknown();
      const form = formOf(event);
      const me = await registered(tx, event.id, device);
      if (me) return { ...form, me };
      if (!form.open) throw new AppError('INVALID_STATE', 'Kayıtlar kapandı.');

      // Without the cookie a lost answer would turn into a second registration on retry.
      if (!known)
        throw new AppError(
          'VALIDATION',
          'Telefonunuz kaydı doğrulayamadı. Tekrar deneyin; olmazsa sayfayı Chrome veya Safari ile açın ya da görevliye söyleyin.',
        );
      const scope = eq(participants.eventId, event.id);
      const [row] = await tx.select({ total: count() }).from(participants).where(scope);
      if (row!.total >= LIMITS.participantsPerEvent)
        throw new AppError('CONFLICT', 'Katılımcı sınırına ulaşıldı.');
      if (input.studentNo) {
        const [taken] = await tx
          .select({ id: participants.id })
          .from(participants)
          .where(and(scope, eq(participants.externalId, input.studentNo)));
        if (taken)
          throw new AppError('CONFLICT', 'Bu numarayla zaten kayıt var.', {
            studentNo: 'Bu numarayla zaten kayıt var. Kaydı siz yapmadıysanız görevliye söyleyin.',
          });
      }
      const normalizedName = normalizeName(name);
      await reopenNames(tx, event.id, [normalizedName]);
      await tx.insert(participants).values({
        eventId: event.id,
        displayName: name,
        normalizedName,
        externalId: input.studentNo,
        deviceHash: device,
      });
      await updateEvent(tx, event.id);
      await audit(tx, { eventId: event.id, actorId: null, action: 'participant.joined' });
      return { ...form, me: { name } };
    });
    res.json(state);
  });

  return router;
}
