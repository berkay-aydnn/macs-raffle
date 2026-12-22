import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

export function createDatabase(connectionString: string, max = 10) {
  const pool = new pg.Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 15_000,
    lock_timeout: 8_000,
    idle_in_transaction_session_timeout: 20_000,
  });
  pool.on('error', (error) =>
    console.error(JSON.stringify({ level: 'error', msg: 'pg pool', error: error.message })),
  );
  // Nothing else listens to a connection while a query uses it, and an unheard error ends the process.
  pool.on('connect', (client) =>
    client.on('error', () =>
      setImmediate(() => {
        try {
          // Drizzle does not give back a connection whose BEGIN failed, so the pool would run dry.
          client.release(true);
        } catch {
          /* already given back */
        }
      }),
    ),
  );
  return { db: drizzle(pool, { schema }), pool };
}
export type Database = ReturnType<typeof createDatabase>['db'];
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
