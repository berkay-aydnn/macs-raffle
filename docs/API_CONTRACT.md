# API contract

Types: `packages/shared/src/index.ts`, request schemas: `schemas.ts` next to it. All bodies are JSON. Every event route needs a
session; organizers see only their own events (others answer 404), admins see all.
Errors: `{ "error": { "code", "message", "fields?" }, "requestId" }`. Messages are Turkish and user-facing.

| Route                                                     | Body → response                                     | Rules                                                                                       |
| --------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| POST /api/auth/login                                      | loginSchema → `{user}`                              | DB-backed throttle per IP and per IP + username                                             |
| POST /api/auth/logout                                     | → 204                                               |                                                                                             |
| GET /api/auth/me                                          | → `{user: User \| null}`                            | 200 even when signed out                                                                    |
| GET /api/health                                           | → `{status:"ok"}`                                   | checks the database, 503 otherwise                                                          |
| GET /api/events                                           | → `{events: EventSummary[]}`                        | newest first                                                                                |
| POST /api/events                                          | createEventSchema → 201 `{event: EventDetail}`      |                                                                                             |
| GET /api/events/:id                                       | → `{event}`                                         |                                                                                             |
| PATCH /api/events/:id                                     | updateEventSchema → `{event}`                       | name/description: DRAFT, READY. animationMs/soundEnabled/maskNames: until COMPLETED         |
| DELETE /api/events/:id                                    | → 204                                               | DRAFT or READY only                                                                         |
| GET /api/events/:id/participants                          | query → ParticipantPage                             |                                                                                             |
| POST /api/events/:id/participants                         | participantSchema → 201 `{event}`                   | DRAFT                                                                                       |
| POST /api/events/:id/participants/import                  | importSchema → ImportReport                         | DRAFT; dryRun writes nothing                                                                |
| POST /api/events/:id/participants/bulk-delete             | bulkDeleteSchema → `{event}`                        | DRAFT; `all` needs the current revision                                                     |
| POST /api/events/:id/participants/confirm-distinct        | confirmDistinctSchema → `{event}`                   | DRAFT; needs the current revision; a new namesake reopens the group                         |
| PATCH, DELETE /api/events/:id/participants/:participantId | participantSchema / – → `{event}`                   | DRAFT                                                                                       |
| POST /api/events/:id/prizes                               | prizeSchema → 201 `{event}`                         | DRAFT                                                                                       |
| PUT /api/events/:id/prizes/order                          | prizeOrderSchema (all ids) → `{event}`              | DRAFT                                                                                       |
| PATCH, DELETE /api/events/:id/prizes/:prizeId             | prizeSchema / – → `{event}`                         | DRAFT                                                                                       |
| POST /api/events/:id/lock                                 | revisionSchema → `{event}`                          | DRAFT → READY; needs empty readiness; stores list hash                                      |
| POST /api/events/:id/unlock                               | revisionSchema → `{event}`                          | READY → DRAFT                                                                               |
| POST /api/events/:id/draw                                 | drawSchema + `Idempotency-Key` → DrawResponse       | READY/ACTIVE; prize must be activePrizeId; DRAW_PENDING until the previous draw is revealed |
| POST /api/events/:id/reveal                               | `{requestId}` → 204                                 | reveal_at = min(reveal_at, now)                                                             |
| POST /api/events/:id/complete                             | revisionSchema → `{event}`                          | ACTIVE → COMPLETED, also early                                                              |
| POST /api/events/:id/archive                              | revisionSchema → `{event}`                          | COMPLETED → ARCHIVED                                                                        |
| GET /api/events/:id/results                               | → ResultsResponse                                   |                                                                                             |
| GET /api/events/:id/audit                                 | → `{entries: AuditEntry[]}`                         |                                                                                             |
| GET /api/events/:id/export                                | → text/csv                                          | UTF-8 BOM, `;` separator, formula-safe cells                                                |
| POST /api/events/:id/presentation-access                  | → 201 PresentationLink                              | 24 h                                                                                        |
| DELETE /api/events/:id/presentation-access                | → 204                                               | revokes all links                                                                           |
| GET /api/presentation/:eventId                            | `Authorization: Bearer <token>` → PresentationState | read only                                                                                   |

Every mutation of an event, its participants or prizes locks the event row `FOR UPDATE`, bumps
`events.revision` once and writes one audit row in the same transaction.
