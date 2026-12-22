import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { sql } from 'drizzle-orm';
import express, { type ErrorRequestHandler, type Request } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { z } from 'zod';
import { LIMITS } from '@macs/shared';
import type { Context } from './context.ts';
import { rateStore } from './modules/auth/rate-store.ts';
import { authRouter } from './modules/auth/router.ts';
import { loadSession } from './modules/auth/session.ts';
import { drawsRouter } from './modules/draws/router.ts';
import { eventsRouter } from './modules/events/router.ts';
import { joinRouter } from './modules/join/router.ts';
import { presentationRouter } from './modules/presentation/router.ts';
import { bearerToken, findLink } from './modules/presentation/service.ts';
import { AppError, requireUser } from './shared/http.ts';

const notFound = () => new AppError('NOT_FOUND', 'İstenen kaynak bulunamadı.');
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
const importPath = /^\/events\/[^/]+\/participants\/import\/?$/iu;

function validUuid(value: string): boolean {
  try {
    return uuid.test(decodeURIComponent(value));
  } catch {
    return false;
  }
}

function errorProperty(error: unknown, key: string): string | undefined {
  if (typeof error !== 'object' || error === null) return;
  const value = (error as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : undefined;
}

const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) return next(error);
  let failure: AppError;
  const type = errorProperty(error, 'type');
  const cause = error instanceof Error ? error.cause : undefined;
  const code = errorProperty(cause, 'code') ?? errorProperty(error, 'code');
  if (error instanceof AppError) failure = error;
  else if (type === 'entity.too.large')
    failure = new AppError('PAYLOAD_TOO_LARGE', 'Gönderilen veri çok büyük.');
  else if (
    type === 'entity.parse.failed' ||
    type === 'charset.unsupported' ||
    type === 'encoding.unsupported' ||
    code === '22021'
  )
    failure = new AppError('VALIDATION', 'Gönderilen JSON verisi geçersiz.');
  else if (code?.startsWith('23') || code === '55P03' || code === '40P01' || code === '40001')
    failure = new AppError('CONFLICT', 'İşlem mevcut verilerle çakışıyor. Tekrar deneyin.');
  else if (error instanceof URIError) failure = notFound();
  else {
    // Query errors carry their parameters (names) in the message, so log only where it happened.
    const stack = error instanceof Error ? (error.stack?.match(/^\s+at .+$/gmu) ?? []) : [];
    const name = error instanceof Error ? error.name : typeof error;
    console.error(
      JSON.stringify({ level: 'error', id: req.id, name, code, stack: stack.slice(0, 6) }),
    );
    failure = new AppError('INTERNAL', 'Beklenmeyen bir hata oluştu.');
  }
  res.status(failure.status).json({
    error: { code: failure.code, message: failure.message, fields: failure.fields },
    requestId: req.id,
  });
};

export function createApp(context: Context): express.Express {
  z.config(z.locales.tr());
  const { config, db } = context;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY);
  app.use((req, res, next) => {
    req.id = randomUUID();
    res.set('X-Request-Id', req.id);
    const start = performance.now();
    res.on('finish', () => {
      const route: unknown = req.route?.path;
      // Express unsets baseUrl when no route answered, and an error in here would end the process.
      const mount = ((req.baseUrl as string | undefined) ?? '').replace(/\/[^/]+/gu, (segment) =>
        validUuid(segment.slice(1)) ? '/:id' : segment.toLowerCase(),
      );
      console.log(
        JSON.stringify({
          method: req.method,
          path: typeof route === 'string' ? mount + route : (res.locals.route ?? '/*'),
          status: res.statusCode,
          ms: Math.round(performance.now() - start),
          id: req.id,
        }),
      );
    });
    next();
  });
  app.use(
    helmet({
      strictTransportSecurity: config.NODE_ENV === 'production' ? undefined : false,
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
        },
      },
    }),
  );

  const api = express.Router();
  api.use((_req, res, next) => {
    res.locals.route = '/api/*';
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    next();
  });
  /**
   * A whole hall can share one address. Callers who prove who they are get a limit of their own, so
   * nobody on the same network can use up the organizer's or the projector's.
   */
  const limiter = (
    limit: number,
    prefix: string,
    caller: (req: Request) => Promise<string | undefined> | string | undefined = () => undefined,
  ) =>
    rateLimit({
      windowMs: 60_000,
      limit,
      store: rateStore(db, prefix, 60_000),
      keyGenerator: async (req) => (await caller(req)) ?? ipKeyGenerator(req.ip ?? ''),
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, _res, next) =>
        next(
          new AppError('RATE_LIMITED', 'Çok fazla istek gönderdiniz. Daha sonra tekrar deneyin.'),
        ),
    });
  const generalLimit = limiter(300, 'api:', (req) => req.user && `user:${req.user.id}`);
  // Every screen polls once a second, and several can use the same link.
  const presentationLimit = limiter(1800, 'presentation:', async (req) => {
    const link = await findLink(db, bearerToken(req));
    return link && `link:${link}`;
  });
  // Everyone at the door may share the campus address, so this only stops a flood.
  const joinLimit = limiter(1200, 'join:');
  api.use(['/auth', '/events'], loadSession(context));
  api.use((req, res, next) => {
    const limit = /^\/presentation(?:\/|$)/iu.test(req.path)
      ? presentationLimit
      : /^\/join(?:\/|$)/iu.test(req.path)
        ? joinLimit
        : generalLimit;
    return limit(req, res, (error?: unknown) => {
      if (error && !(error instanceof AppError) && /^\/health\/?$/iu.test(req.path)) {
        next();
      } else {
        next(error);
      }
    });
  });
  api.use((req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('Origin');
      if (
        origin !== config.APP_URL &&
        (origin !== undefined || req.get('Sec-Fetch-Site') !== 'same-origin')
      ) {
        throw new AppError('FORBIDDEN', 'İstek kaynağına izin verilmiyor.');
      }
      if (
        (Number(req.get('Content-Length')) > 0 || req.get('Transfer-Encoding')) &&
        !req.is('application/json')
      ) {
        throw new AppError('VALIDATION', 'İstek gövdesi JSON biçiminde olmalıdır.');
      }
    }
    const [, resource, id, collection, childId] = req.path.split('/');
    const root = resource?.toLowerCase();
    if (id && (root === 'events' || root === 'presentation') && !validUuid(id)) throw notFound();
    if (
      root === 'events' &&
      childId &&
      ['PATCH', 'DELETE'].includes(req.method) &&
      ['participants', 'prizes'].includes(collection?.toLowerCase() ?? '') &&
      !validUuid(childId)
    ) {
      throw notFound();
    }
    next();
  });
  // Before any body is read: an import may be large, and only signed-in people may send one.
  api.use('/events', (req, _res, next) => {
    requireUser(req);
    next();
  });
  const json = express.json({ limit: '100kb' });
  const importJson = express.json({ limit: LIMITS.importBytes * 6 + 1024 });
  api.use((req, res, next) =>
    (req.method === 'POST' && importPath.test(req.path) ? importJson : json)(req, res, next),
  );

  api.get('/health', async (req, res) => {
    try {
      await db.execute(sql`SELECT 1`);
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({
        error: { code: 'INTERNAL', message: 'Veritabanına ulaşılamıyor.' },
        requestId: req.id,
      });
    }
  });
  api.use('/presentation', presentationRouter(context));
  api.use('/join', joinRouter(context));
  api.use('/auth', authRouter(context));
  api.use('/events', eventsRouter(context), drawsRouter(context));
  api.use(() => {
    throw notFound();
  });
  app.use('/api', api);
  app.use(errorHandler);
  return app;
}
