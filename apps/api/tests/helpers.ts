import { randomInt, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { inject } from 'vitest';
import type { User } from '@macs/shared';
import type { Context } from '../src/context.ts';
import { loadConfig } from '../src/config.ts';
import { createDatabase } from '../src/database/client.ts';
import { migrate } from '../src/database/migrate.ts';
import { events, participants, prizes, users } from '../src/database/schema.ts';
import { normalizeName } from '@macs/shared';

/** Fresh database per test file. Call `close()` in afterAll. */
export async function createTestContext() {
  const admin = createDatabase(inject('databaseUrl'), 1);
  const name = `t_${randomUUID().replaceAll('-', '')}`;
  await admin.pool.query(`CREATE DATABASE ${name}`);
  const url = new URL(inject('databaseUrl'));
  url.pathname = `/${name}`;
  const { db, pool } = createDatabase(url.toString(), 20);
  await migrate(pool, new URL('../migrations/', import.meta.url));
  const context: Context = {
    config: loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: url.toString(),
      SESSION_SECRET: 'test-only-secret-test-only-secret-00',
      APP_URL: 'http://localhost:5173',
    }),
    db,
    randomIndex: (max) => randomInt(max),
  };
  return {
    context,
    pool,
    close: async () => {
      await pool.end();
      await admin.pool.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.pool.end();
    },
  };
}

export async function seedUser(context: Context, role: User['role'] = 'organizer'): Promise<User> {
  const [row] = await context.db
    .insert(users)
    .values({ username: `u-${randomUUID()}`, passwordHash: 'unusable', role })
    .returning();
  return { id: row!.id, username: row!.username, role };
}

/** Event with `count` participants and one prize per quantity. Status is set last because of the DB lock triggers. */
export async function seedEvent(
  context: Context,
  owner: User,
  options: { count: number; quantities: number[]; status?: 'DRAFT' | 'READY' },
) {
  const { db } = context;
  const [event] = await db
    .insert(events)
    .values({ name: 'Test etkinliği', createdBy: owner.id })
    .returning();
  const people = Array.from({ length: options.count }, (_, i) => ({
    eventId: event!.id,
    externalId: String(i + 1).padStart(5, '0'),
    displayName: `Katılımcı ${i + 1}`,
    normalizedName: normalizeName(`Katılımcı ${i + 1}`),
  }));
  for (let i = 0; i < people.length; i += 1000)
    await db.insert(participants).values(people.slice(i, i + 1000));
  if (options.quantities.length > 0)
    await db
      .insert(prizes)
      .values(
        options.quantities.map((quantity, i) => ({
          eventId: event!.id,
          name: `Ödül ${i + 1}`,
          quantity,
          drawOrder: i,
        })),
      );
  if (options.status === 'READY')
    await db.update(events).set({ status: 'READY' }).where(eq(events.id, event!.id));
  return event!.id;
}
