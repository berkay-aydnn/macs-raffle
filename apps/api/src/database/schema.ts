import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { EventStatus, Role } from '@macs/shared';

// Types for queries. Constraints, indexes and triggers live in migrations/*.sql.
const at = (name: string) => timestamp(name, { withTimezone: true });
const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => at('created_at').notNull().defaultNow();

export const users = pgTable('users', {
  id: id(),
  username: text('username').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').$type<Role>().notNull(),
  createdAt: createdAt(),
  updatedAt: at('updated_at').notNull().defaultNow(),
});
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id').notNull(),
  expiresAt: at('expires_at').notNull(),
  createdAt: createdAt(),
});
export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  hits: integer('hits').notNull(),
  windowEndsAt: at('window_ends_at').notNull(),
});
export const events = pgTable('events', {
  id: id(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  status: text('status').$type<EventStatus>().notNull().default('DRAFT'),
  createdBy: uuid('created_by').notNull(),
  revision: integer('revision').notNull().default(0),
  participantListHash: text('participant_list_hash'),
  animationMs: integer('animation_ms').notNull().default(4000),
  soundEnabled: boolean('sound_enabled').notNull().default(false),
  maskNames: boolean('mask_names').notNull().default(false),
  joinCode: text('join_code'),
  registrationOpen: boolean('registration_open').notNull().default(false),
  createdAt: createdAt(),
  startedAt: at('started_at'),
  completedAt: at('completed_at'),
});
export const participants = pgTable('participants', {
  id: id(),
  eventId: uuid('event_id').notNull(),
  externalId: text('external_participant_id'),
  displayName: text('display_name').notNull(),
  normalizedName: text('normalized_name').notNull(),
  distinctConfirmed: boolean('distinct_confirmed').notNull().default(false),
  deviceHash: text('device_hash'),
  createdAt: createdAt(),
});
export const prizes = pgTable('prizes', {
  id: id(),
  eventId: uuid('event_id').notNull(),
  name: text('name').notNull(),
  quantity: integer('quantity').notNull(),
  drawOrder: integer('draw_order').notNull(),
  createdAt: createdAt(),
});
export const drawRequests = pgTable('draw_requests', {
  id: id(),
  eventId: uuid('event_id').notNull(),
  prizeId: uuid('prize_id').notNull(),
  idempotencyKey: uuid('idempotency_key').notNull(),
  winnerCount: integer('winner_count').notNull(),
  operatorId: uuid('operator_id').notNull(),
  revealAt: at('reveal_at').notNull(),
  createdAt: createdAt(),
});
export const draws = pgTable('draws', {
  id: id(),
  eventId: uuid('event_id').notNull(),
  requestId: uuid('request_id').notNull(),
  participantId: uuid('participant_id').notNull(),
  prizeId: uuid('prize_id').notNull(),
  sequenceNumber: integer('sequence_number').notNull(),
  operatorId: uuid('operator_id').notNull(),
  eligibleCount: integer('eligible_count').notNull(),
  algorithmVersion: text('algorithm_version').notNull(),
  createdAt: createdAt(),
});
export const auditLogs = pgTable('audit_logs', {
  id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
  eventId: uuid('event_id'),
  actorId: uuid('actor_id'),
  action: text('action').notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
});
export const presentationAccess = pgTable('presentation_access', {
  id: id(),
  eventId: uuid('event_id').notNull(),
  tokenHash: text('token_hash').notNull(),
  expiresAt: at('expires_at').notNull(),
  revokedAt: at('revoked_at'),
  createdAt: createdAt(),
});
