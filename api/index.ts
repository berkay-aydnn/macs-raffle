import { randomInt } from 'node:crypto';
import { createApp } from '../apps/api/src/app.ts';
import { loadConfig } from '../apps/api/src/config.ts';
import { createDatabase } from '../apps/api/src/database/client.ts';

// Vercel entry point. Behind Vercel there is exactly one trusted proxy.
const config = loadConfig({
  ...process.env,
  NODE_ENV: 'production',
  // Neon's pooler rejects the session timeouts we set at connect time.
  DATABASE_URL: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL,
  TRUST_PROXY: '1',
  APP_URL: process.env.APP_URL ?? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`,
});
const { db } = createDatabase(config.DATABASE_URL, 5);

export default createApp({ config, db, randomIndex: (max) => randomInt(max) });
