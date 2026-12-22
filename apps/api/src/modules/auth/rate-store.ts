import { sql } from 'drizzle-orm';
import type { Store } from 'express-rate-limit';
import type { Database } from '../../database/client.ts';

export async function incrementLimits(db: Database, keys: string[], windowMs: number) {
  const values = sql.join(
    keys.map((key) => sql`(${key}, 1, now() + ${windowMs}::int * interval '1 millisecond')`),
    sql`, `,
  );
  const result = await db.execute<{ key: string; hits: number; window_ends_at: string }>(sql`
    INSERT INTO rate_limits (key, hits, window_ends_at) VALUES ${values}
    ON CONFLICT (key) DO UPDATE SET
      hits = CASE WHEN rate_limits.window_ends_at <= now() THEN 1 ELSE rate_limits.hits + 1 END,
      window_ends_at = CASE WHEN rate_limits.window_ends_at <= now()
                            THEN EXCLUDED.window_ends_at ELSE rate_limits.window_ends_at END
    RETURNING key, hits, window_ends_at`);
  return result.rows;
}

export function rateStore(db: Database, prefix: string, windowMs: number): Store {
  return {
    prefix,
    async increment(key) {
      const [row] = await incrementLimits(db, [prefix + key], windowMs);
      return { totalHits: row!.hits, resetTime: new Date(row!.window_ends_at) };
    },
    async decrement(key) {
      await db.execute(
        sql`UPDATE rate_limits SET hits = greatest(hits - 1, 0) WHERE key = ${prefix + key}`,
      );
    },
    async resetKey(key) {
      await db.execute(sql`DELETE FROM rate_limits WHERE key = ${prefix + key}`);
    },
  };
}
