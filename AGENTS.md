# Guide for coding agents

MACS Çekiliş picks random winners from an uploaded participant list at MACS (ESOGÜ) events.

## The invariant

**Bir katılımcı aynı etkinlikte en fazla bir defa kazanabilir. Bu kural frontend, backend ve veritabanı
seviyesinde korunur.**

Also non-negotiable:

- The server picks winners with `node:crypto` `randomInt`, uniformly, without replacement. Never `Math.random` (lint error).
- The animation only visualises a result that is already committed.
- One draw is one transaction: event row lock → idempotency key → state and revision checks → pick → insert → audit.
- After `lock`, participants and prizes are frozen. Draws and audit rows are append-only. Database triggers enforce both.
- The presentation endpoint never returns an unrevealed winner or the participant list.
- No predetermined winners, hidden weights or result editing, and no "provably fair" claim.

## Layout

- `packages/shared` – HTTP contract (types, zod), CSV parser, name helpers
- `apps/api` – Express 5, Drizzle, SQL migrations in `migrations/`; domain logic in `modules/*`, separate from routers
- `apps/web` – Vue 3 SPA; `features/*` by domain
- `design-system/macs-raffle/tokens.css` – the theme, imported by the web app
- `apps/api/src/vercel.ts` + `scripts/build-vercel.ts` – Vercel entry and build; `Dockerfile` + `compose.yaml` – the main deployment target
- `docs/` – spec, architecture, decisions, deployment, audits

## Commands

`npm run dev:db`, `dev:api`, `dev:web` · `npm run lint` · `npm run format` · `npm run typecheck` · `npm test` ·
`npm run build && npm run test:e2e`

Tests use a real PostgreSQL (embedded, or `TEST_DATABASE_URL`). Do not mock the database for draw logic.

## Rules

- Do not add features nobody asked for. No Redis, queues, WebSockets or microservices without a proven need.
- The API must stay stateless: it also runs as a serverless function.
- User-facing text is Turkish; code, comments and commits are English. Conventional Commits, small and logical.
- Change the schema only with a new file in `apps/api/migrations`. Never edit an applied migration.
- Never commit `.env`, dumps, real participant lists or real results. Demo data is synthetic.
- Never log names, tokens or passwords.
- Do not change production DNS or hosting without explicit approval.
- Update `docs/` and `CHANGELOG.md` in the commit that changes behaviour. Skills used so far: `docs/SKILL_USAGE.md`.
