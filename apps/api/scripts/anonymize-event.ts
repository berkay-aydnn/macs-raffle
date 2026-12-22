import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createDatabase, type Database } from '../src/database/client.ts';
import { events } from '../src/database/schema.ts';
import { audit, updateEvent } from '../src/modules/events/event-access.ts';

/** Removes personal data from a finished event. Draws, prizes and the audit trail stay. */
export async function anonymizeEvent(db: Database, eventId: string): Promise<number> {
  return db.transaction(async (tx) => {
    const [event] = await tx.select().from(events).where(eq(events.id, eventId)).for('update');
    if (!event) throw new Error('Etkinlik bulunamadı.');
    if (event.status !== 'COMPLETED' && event.status !== 'ARCHIVED')
      throw new Error('Yalnızca tamamlanmış veya arşivlenmiş etkinlikler anonimleştirilebilir.');
    await tx.execute(sql`SET LOCAL raffle.retention = 'on'`);
    // Numbered by random id, so the number says nothing about the original list order.
    const { rowCount } = await tx.execute(sql`
      UPDATE participants p
      SET display_name = 'Silinmiş katılımcı ' || n.number,
          normalized_name = 'Silinmiş katılımcı ' || n.number,
          external_participant_id = NULL,
          device_hash = NULL
      FROM (SELECT id, row_number() OVER (ORDER BY id) AS number
            FROM participants WHERE event_id = ${eventId}) n
      WHERE p.id = n.id`);
    await updateEvent(tx, eventId);
    const participantCount = rowCount ?? 0;
    await audit(tx, {
      eventId,
      actorId: null,
      action: 'event.anonymized',
      metadata: { participantCount },
    });
    return participantCount;
  });
}

async function main() {
  const { values } = parseArgs({ options: { event: { type: 'string' } } });
  const eventId = z.uuid().safeParse(values.event);
  if (!eventId.success) throw new Error('Kullanım: anonymize-event.ts --event <uuid>');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL tanımlı değil.');
  const { db, pool } = createDatabase(process.env.DATABASE_URL, 1);
  try {
    console.log(`${await anonymizeEvent(db, eventId.data)} katılımcı anonimleştirildi.`);
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
