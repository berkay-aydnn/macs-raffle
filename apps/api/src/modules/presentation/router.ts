import { Router } from 'express';
import type { Context } from '../../context.ts';
import { bearerToken, getPresentationState } from './service.ts';

/** Mounted at /api/presentation. Needs no session: the bearer token is the credential. */
export function presentationRouter(context: Context): Router {
  const router = Router();
  router.get('/:eventId', async (req, res) => {
    res
      .set('Cache-Control', 'no-store')
      .json(await getPresentationState(context, req.params.eventId, bearerToken(req)));
  });
  return router;
}
