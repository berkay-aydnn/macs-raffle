import { access, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const databaseDir = join(import.meta.dirname, '../../../.local/pg');
await mkdir(databaseDir, { recursive: true });
const server = new EmbeddedPostgres({
  databaseDir,
  port: 55433,
  user: 'postgres',
  password: process.env.RAFFLE_DEV_DB_PASSWORD ?? 'postgres',
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
  onLog: () => {},
  onError: () => {},
});

try {
  const initialized = await access(join(databaseDir, 'PG_VERSION')).then(
    () => true,
    () => false,
  );
  if (!initialized) await server.initialise();
  await server.start();
  console.log('Geliştirme veritabanı 127.0.0.1:55433 adresinde çalışıyor.');
} catch {
  console.error('Geliştirme veritabanı başlatılamadı.');
  process.exitCode = 1;
}
