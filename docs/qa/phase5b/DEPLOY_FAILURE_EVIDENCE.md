# Phase 5B deploy failure evidence

## Web build root cause
TypeScript error during `next build` typecheck in `packages/db/src/services/admin-authoritative.ts`:
`updatedAt` was set on `worldState`, but the `world_state` table has no `updatedAt` column.

Symptom on Render: `ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL @lorsain/web@0.1.0 build: next build` with no underlying Next error until `pnpm --reporter=append-only` was used locally.

Fix: remove `updatedAt` from the `worldState` update in owner bootstrap.
Build logging: Render web `buildCommand` now uses `pnpm --reporter=append-only --filter @lorsain/web... run build`.

## Clean production build
Command: `pnpm --reporter=append-only --filter @lorsain/web... run build` with `NODE_ENV=production`.
Result: **PASS** (exit 0). Log: `docs/qa/phase5b/web-build.log`.

Limitation: WSL/Docker unavailable on this machine; reproduction was Windows + Node 24 / pnpm 9.15.9 matching the same Next typecheck failure Render hit. Linux case-sensitivity was not the failure mode.

## Worker empty-DB survival
Command: `node scripts/qa-worker-empty-db.mjs` against a fresh empty database on local embedded PostgreSQL 16 (Render uses PG 18; `42P01` behavior is the same).
Result: **PASS** — process stayed alive and logged `waiting (schema_missing)`.
Log: `docs/qa/phase5b/worker-empty-db.log`.
