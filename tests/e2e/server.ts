import { mkdtempSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { createDatabase } from '../../apps/api/src/database/client.ts';
import { migrate } from '../../apps/api/src/database/migrate.ts';
import { E2E_PASSWORD, E2E_USER } from './credentials.ts';

const port = process.argv[2]!;
const migrations = new URL('../../apps/api/migrations/', import.meta.url);
let stopDatabase = async () => {};
let base = process.env.TEST_DATABASE_URL;
if (!base) {
  const directory = mkdtempSync(join(tmpdir(), 'macs-raffle-e2e-'));
  const pgPort = Number(port) + 1000;
  const server = new EmbeddedPostgres({
    databaseDir: directory,
    port: pgPort,
    user: 'postgres',
    password: 'postgres',
    persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {},
  });
  await server.initialise();
  await server.start();
  base = `postgres://postgres:postgres@127.0.0.1:${pgPort}/postgres`;
  stopDatabase = async () => {
    await server.stop();
    rmSync(directory, { recursive: true, force: true });
  };
}
const name = `e2e_${randomUUID().replaceAll('-', '')}`;
const admin = createDatabase(base, 1);
await admin.pool.query(`CREATE DATABASE ${name}`);
await admin.pool.end();
const url = new URL(base);
url.pathname = `/${name}`;
const database = createDatabase(url.toString(), 1);
await migrate(database.pool, migrations);
await database.pool.end();

const env = {
  ...process.env,
  NODE_ENV: 'production',
  PORT: port,
  DATABASE_URL: url.toString(),
  SESSION_SECRET: 'e2e-only-secret-e2e-only-secret-0000',
  APP_URL: `http://localhost:${port}`,
  WEB_DIST: join(import.meta.dirname, '../../apps/web/dist'),
};
const created = spawnSync(
  'npx',
  ['tsx', 'apps/api/scripts/create-user.ts', '--username', E2E_USER, '--role', 'organizer'],
  {
    env: { ...env, RAFFLE_PASSWORD: E2E_PASSWORD },
    stdio: 'inherit',
  },
);
if (created.status !== 0) process.exit(1);

const api = spawn('node', ['apps/api/dist/server.js'], {
  env,
  stdio: ['ignore', 'ignore', 'inherit'],
});
const stop = async () => {
  api.kill('SIGTERM');
  await stopDatabase();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
api.on('exit', (code) => {
  if (code) process.exit(code);
});
