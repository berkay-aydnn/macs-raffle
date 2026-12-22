import { Router } from 'express';
import { z } from 'zod';
import { drawSchema, revisionSchema } from '@macs/shared/schemas';
import type { Context } from '../../context.ts';
import { parse, requireUser } from '../../shared/http.ts';
import { createPresentationLink, revokePresentationLinks } from '../presentation/service.ts';
import { exportDisposition, winnersCsv } from './export.ts';
import { archiveEvent, completeEvent, draw, getAudit, getResults, reveal } from './service.ts';

const revealSchema = z.object({ requestId: z.uuid() });

/** Mounted at /api/events. */
export function drawsRouter(context: Context): Router {
  const router = Router();

  router.post('/:id/draw', async (req, res) => {
    const user = requireUser(req);
    const input = parse(drawSchema, req.body);
    res.json(await draw(context, user, req.params.id, req.get('Idempotency-Key'), input));
  });
  router.post('/:id/reveal', async (req, res) => {
    const user = requireUser(req);
    const { requestId } = parse(revealSchema, req.body);
    await reveal(context, user, req.params.id, requestId);
    res.status(204).end();
  });
  router.post('/:id/complete', async (req, res) => {
    const user = requireUser(req);
    const { revision } = parse(revisionSchema, req.body);
    res.json({ event: await completeEvent(context, user, req.params.id, revision) });
  });
  router.post('/:id/archive', async (req, res) => {
    const user = requireUser(req);
    const { revision } = parse(revisionSchema, req.body);
    res.json({ event: await archiveEvent(context, user, req.params.id, revision) });
  });
  router.get('/:id/results', async (req, res) => {
    res.json(await getResults(context, requireUser(req), req.params.id));
  });
  router.get('/:id/audit', async (req, res) => {
    res.json({ entries: await getAudit(context, requireUser(req), req.params.id) });
  });
  router.get('/:id/export', async (req, res) => {
    const { event, winners } = await getResults(context, requireUser(req), req.params.id);
    res
      .set('Content-Type', 'text/csv; charset=utf-8')
      .set('Content-Disposition', exportDisposition(event.name))
      .set('Cache-Control', 'no-store')
      .send(winnersCsv(winners));
  });
  router.post('/:id/presentation-access', async (req, res) => {
    res.status(201).json(await createPresentationLink(context, requireUser(req), req.params.id));
  });
  router.delete('/:id/presentation-access', async (req, res) => {
    await revokePresentationLinks(context, requireUser(req), req.params.id);
    res.status(204).end();
  });

  return router;
}
