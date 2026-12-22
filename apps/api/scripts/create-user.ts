import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';
import { eq, sql } from 'drizzle-orm';
import { createDatabase } from '../src/database/client.ts';
import { sessions, users } from '../src/database/schema.ts';
import { hashPassword } from '../src/modules/auth/password.ts';

async function promptPassword(): Promise<string> {
  if (!process.stdin.isTTY) throw new Error('RAFFLE_PASSWORD tanımlanmalıdır.');
  const output = new Writable({
    write(_chunk, _encoding, callback) {
      callback();
    },
  });
  const readline = createInterface({
    input: process.stdin,
    output,
    terminal: true,
    historySize: 0,
  });
  const abort = new AbortController();
  readline.once('close', () => abort.abort());
  readline.once('SIGINT', () => abort.abort());
  process.stderr.write('Parola: ');
  try {
    return await readline.question('', { signal: abort.signal });
  } catch {
    throw new Error('Parola girişi iptal edildi.');
  } finally {
    readline.close();
    process.stderr.write('\n');
  }
}

async function main() {
  const { values } = parseArgs({
    options: { username: { type: 'string' }, role: { type: 'string' } },
  });
  const username = values.username?.trim();
  const role = values.role;
  if (
    !username ||
    username.length > 64 ||
    username.includes('\0') ||
    (role !== 'admin' && role !== 'organizer')
  ) {
    throw new Error('Kullanım: --username x --role admin|organizer');
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL tanımlanmalıdır.');
  const password = process.env.RAFFLE_PASSWORD ?? (await promptPassword());
  if (password.length < 12 || password.length > 256) {
    throw new Error('Parola 12 ile 256 karakter arasında olmalıdır.');
  }

  const passwordHash = await hashPassword(password);
  const { db, pool } = createDatabase(url, 1);
  try {
    await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ username, role, passwordHash })
        .onConflictDoUpdate({
          target: users.username,
          set: { role, passwordHash, updatedAt: sql`now()` },
        })
        .returning({ id: users.id });
      await tx.delete(sessions).where(eq(sessions.userId, user!.id));
    });
  } catch {
    throw new Error('Kullanıcı kaydedilemedi.');
  } finally {
    await pool.end();
  }
  console.log('Kullanıcı kaydedildi ve önceki oturumları kapatıldı.');
}

try {
  await main();
} catch (error) {
  const message =
    error instanceof Error && !('code' in error) ? error.message : 'Kullanıcı kaydedilemedi.';
  console.error(message);
  process.exitCode = 1;
}
