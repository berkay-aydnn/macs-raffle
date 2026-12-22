import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createDatabase } from '../src/database/client.ts';
import { createTestContext } from './helpers.ts';

let t: Awaited<ReturnType<typeof createTestContext>>;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(() => t?.close());

it('goes on after losing a connection in the middle of a transaction', async () => {
  // One connection only: the pool is dead if a lost one is never given back.
  const { db, pool } = createDatabase(t.context.config.DATABASE_URL, 1);
  const works = async () => (await db.execute(sql`SELECT 1 AS one`)).rows;
  try {
    await expect(
      db.transaction(async (tx) => {
        const { rows } = await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`);
        await t.pool.query('SELECT pg_terminate_backend($1)', [rows[0]!.pid]);
        await tx.execute(sql`SELECT pg_sleep(5)`);
      }),
    ).rejects.toThrow();
    expect(await works()).toEqual([{ one: 1 }]);

    // The same just before BEGIN, where Drizzle keeps the connection.
    pool.once('acquire', (client) => {
      (
        client as unknown as { connection: { stream: { destroy(): void } } }
      ).connection.stream.destroy();
    });
    await expect(db.transaction((tx) => tx.execute(sql`SELECT 1`))).rejects.toThrow();
    expect(await works()).toEqual([{ one: 1 }]);
  } finally {
    await pool.end();
  }
});
