/**
 * Single source of truth for the HTTP contract. Both apps import from here.
 * Request schemas are in schemas.ts, so the browser bundle does not carry zod.
 */

export const LIMITS = {
  participantsPerEvent: 20_000,
  prizesPerEvent: 50,
  winnersPerDraw: 100,
  importBytes: 2_000_000,
  nameLength: 120,
  externalIdLength: 64,
  animationMinMs: 2000,
  animationMaxMs: 10_000,
  /** 3 s of countdown and 4 s of reel. */
  animationDefaultMs: 7000,
} as const;

export const EVENT_STATUSES = ['DRAFT', 'READY', 'ACTIVE', 'COMPLETED', 'ARCHIVED'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];
export type Role = 'admin' | 'organizer';

export interface User {
  id: string;
  username: string;
  role: Role;
}

export interface Prize {
  id: string;
  name: string;
  quantity: number;
  /** Winners already drawn for this prize. */
  drawn: number;
  drawOrder: number;
}

export type ReadinessCode =
  'REGISTRATION_OPEN' | 'NO_PARTICIPANTS' | 'NO_PRIZES' | 'AMBIGUOUS_NAMES' | 'TOO_MANY_WINNERS';

export interface EventSummary {
  id: string;
  name: string;
  status: EventStatus;
  participantCount: number;
  winnerCount: number;
  plannedWinners: number;
  createdAt: string;
  completedAt: string | null;
}

export interface EventDetail extends EventSummary {
  description: string;
  revision: number;
  animationMs: number;
  soundEnabled: boolean;
  maskNames: boolean;
  participantListHash: string | null;
  /** People can add themselves through the QR code. */
  registrationOpen: boolean;
  /** Last part of the address in the QR code. Null until registration is first opened. */
  joinCode: string | null;
  startedAt: string | null;
  prizes: Prize[];
  /** First prize by drawOrder that still has winners to draw. */
  activePrizeId: string | null;
  remainingParticipants: number;
  /** Made-up people added for a rehearsal. */
  sampleCount: number;
  /** Empty when the event can be locked. */
  readiness: { code: ReadinessCode; message: string }[];
}

export interface Participant {
  id: string;
  name: string;
  normalizedName: string;
  externalId: string | null;
  /** Same normalized name as someone else, an ID is missing, nobody confirmed they differ. */
  ambiguous: boolean;
  /** Stands for everyone who shares this name right now; null when nothing is unclear. */
  group: string | null;
  /** Registered by scanning the QR code; false when an organizer added the row. */
  viaQr: boolean;
}

/** What a phone sees after scanning the code. Nothing about anyone else. */
export interface JoinState {
  eventName: string;
  open: boolean;
  /** The list is locked. Until then a closed registration may open again. */
  ended: boolean;
  /** This phone's registration. */
  me: { name: string } | null;
}
export interface ParticipantPage {
  items: Participant[];
  total: number;
  page: number;
  pageSize: number;
  counts: { all: number; issues: number };
}

export interface ImportReport {
  dryRun: boolean;
  /** Rows that were (or would be) added. */
  added: number;
  /** Same ID and same name as an existing or earlier row: skipped. */
  duplicates: { line: number; name: string; externalId: string | null }[];
  /** Rows that cannot be imported: skipped. */
  errors: { line: number; raw: string; message: string }[];
  /** Same name with a missing ID: imported, but must be resolved before locking. */
  ambiguousNames: string[];
  /** Header cells that were not recognised, so their column is not imported. */
  ignoredColumns: string[];
  preview: { name: string; externalId: string | null }[];
}

export interface Winner {
  drawId: string;
  sequenceNumber: number;
  participantId: string;
  name: string;
  externalId: string | null;
  prizeId: string;
  prizeName: string;
  drawnAt: string;
  /** Someone else in the event has the same name, so the name alone does not identify the winner. */
  sharesName: boolean;
}

export interface DrawResponse {
  requestId: string;
  winners: Winner[];
  /** Decoy names for the reel. Never carries information about the winner. */
  reelNames: string[];
  /** Milliseconds until the result may be shown. 0 when already revealed. */
  revealInMs: number;
  /** True when the idempotency key had already been processed. */
  replayed: boolean;
  event: EventDetail;
}

export interface ResultsResponse {
  event: EventDetail;
  winners: Winner[];
  /** Latest draw not yet revealed, so a refreshed operator screen can recover. */
  pendingRequestId: string | null;
}

export interface AuditEntry {
  id: string;
  action: string;
  actor: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface PresentationLink {
  /** Path with the token in the fragment: /presentation/:eventId#t=... */
  path: string;
  expiresAt: string;
}

export interface PresentationWinner {
  sequenceNumber: number;
  /** Masked when the event asks for it. */
  name: string;
  /** Last characters of the ID, only when the shown name may be ambiguous. */
  hint: string | null;
  prizeName: string;
}

/** What the projector sees. Must never expose an unrevealed winner or the participant list. */
export interface PresentationState {
  eventName: string;
  status: EventStatus;
  prize: { name: string; quantity: number; drawn: number } | null;
  remainingParticipants: number;
  totalWinners: number;
  plannedWinners: number;
  animationMs: number;
  soundEnabled: boolean;
  /** `drawing` until the reveal time passes. The key changes with every draw request. */
  phase: 'idle' | 'drawing' | 'result';
  drawKey: string | null;
  revealInMs: number;
  /** Masked decoys, at most 16, only while drawing. */
  reelNames: string[];
  /** Winners of the latest revealed draw. */
  latest: PresentationWinner[];
  /** Earlier revealed winners, newest first: at most 12, or 200 once the event is completed. */
  recent: PresentationWinner[];
}

export type ErrorCode =
  | 'VALIDATION'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'STALE_REVISION'
  | 'INVALID_STATE'
  | 'NOT_READY'
  | 'PRIZE_EXHAUSTED'
  | 'POOL_EXHAUSTED'
  | 'DRAW_PENDING'
  | 'IDEMPOTENCY_MISMATCH'
  | 'RATE_LIMITED'
  | 'PAYLOAD_TOO_LARGE'
  | 'INTERNAL';

export interface ApiErrorBody {
  error: { code: ErrorCode; message: string; fields?: Record<string, string> };
  requestId: string;
}

/** Turkish-aware key used to spot people who share a name. Never used to merge them. */
export function normalizeName(value: string): string {
  return cleanText(value).toLocaleLowerCase('tr-TR');
}
export function cleanText(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\s\u200b]+/gu, ' ')
    .trim();
}
/** Numbers of made-up people. Real student numbers are digits only. */
export const SAMPLE_PREFIX = 'TEST-';
export const STUDENT_NO = /^[0-9]{5,15}$/u;
/** Student numbers are stored without spaces, so one person is found however the number was typed. */
export function cleanNumber(value: string): string {
  const compact = value.replace(/[\s\u200b]+/gu, '');
  return STUDENT_NO.test(compact) ? compact : cleanText(value);
}
/** "Deniz Can Yılmaz" -> "Deniz C. Y." */
export function maskName(value: string): string {
  const [first = '', ...rest] = cleanText(value).split(' ');
  return [first, ...rest.map((part) => `${[...part][0]!.toLocaleUpperCase('tr-TR')}.`)].join(' ');
}

export { parseParticipantCsv } from './csv.ts';
