import { createDatabase } from '../src/database/client.ts';
import { migrate } from '../src/database/migrate.ts';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL tanımlanmalıdır.');
  process.exitCode = 1;
} else {
  const { pool } = createDatabase(connectionString, 1);
  try {
    const applied = await migrate(pool, new URL('../migrations/', import.meta.url));
    console.log(
      applied.length ? `Uygulanan geçişler: ${applied.join(', ')}` : 'Veritabanı güncel.',
    );
  } catch {
    console.error('Veritabanı geçişleri uygulanamadı.');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
