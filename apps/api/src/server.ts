import { randomInt } from 'node:crypto';
import { extname, join, resolve } from 'node:path';
import express from 'express';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createDatabase } from './database/client.ts';

const config = loadConfig();
const { db, pool } = createDatabase(config.DATABASE_URL);
const app = createApp({ config, db, randomIndex: randomInt });

if (config.NODE_ENV === 'production') {
  const dist = resolve(process.env.WEB_DIST ?? join(import.meta.dirname, '../../web/dist'));
  app.use('/assets', express.static(join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(
    express.static(dist, {
      setHeaders(res, path) {
        if (extname(path) === '.html') res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
  app.get('/{*path}', (req, res) => {
    if (extname(req.path) || /^\/assets(?:\/|$)/iu.test(req.path)) {
      res.sendStatus(404);
      return;
    }
    if (req.path !== '/') res.set('X-Robots-Tag', 'noindex');
    res.set('Cache-Control', 'no-cache').sendFile(join(dist, 'index.html'));
  });
}

const server = app.listen(config.PORT, () => console.log(`API ${config.PORT} portunda çalışıyor.`));
process.once('SIGTERM', () => {
  server.close(async (error) => {
    try {
      await pool.end();
    } finally {
      if (error) process.exitCode = 1;
    }
  });
});
