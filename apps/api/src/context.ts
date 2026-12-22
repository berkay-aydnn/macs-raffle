import type { Config } from './config.ts';
import type { Database } from './database/client.ts';

/** Everything a router needs. `randomIndex(n)` returns a uniform integer in [0, n). */
export interface Context {
  config: Config;
  db: Database;
  randomIndex: (exclusiveMax: number) => number;
}
