import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database, Tx } from '../../database/client.ts';

/**
 * Up to `count` decoy names out of all participants, independent of who won.
 * Participant ids are random v4 uuids, so probing the (event_id, id) index with fresh random uuids
 * samples the list without reading or sorting it. Must not be used to pick winners: the gaps
 * between ids make it only approximately uniform.
 */
export async function randomNames(
  db: Database | Tx,
  eventId: string,
  count: number,
): Promise<string[]> {
  const probes = Array.from({ length: count }, () => randomUUID());
  const { rows } = await db.execute<{ name: string }>(sql`
    SELECT display_name AS name FROM participants
    WHERE event_id = ${eventId} AND id IN (
      SELECT coalesce(
        (SELECT id FROM participants WHERE event_id = ${eventId} AND id >= probe ORDER BY id LIMIT 1),
        (SELECT id FROM participants WHERE event_id = ${eventId} ORDER BY id LIMIT 1))
      FROM unnest(${sql.param(probes)}::uuid[]) AS probe)`);
  return rows.map((row) => row.name);
}
