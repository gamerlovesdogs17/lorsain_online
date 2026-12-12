# Phase 2B Hardening Report

> Status: **IN PROGRESS** — integrity and canon foundations landing; not yet certified.  
> Date: 2026-12-11  
> Related: [PHASE2_INDEPENDENT_REVIEW.md](PHASE2_INDEPENDENT_REVIEW.md) · [CANON_RECONCILIATION.md](CANON_RECONCILIATION.md) · [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md)

## Verdict

Phase 2B critical integrity work is substantially underway. Exact rational STV is ported into sim-core (`countStv` delegates to `countStvExact`). Remaining blockers for revised Phase 2 certification: 2026 historical district fixture recounts, populated visual QA, integrated multiplayer lifecycle demo, and concurrent DB race tests.

**Do not begin Phase 3.** **Do not invite external testers.**

## Finding register

| ID | Finding | Status | Evidence |
|----|---------|--------|----------|
| DEF-001 | Worker advances world every poll interval | **PASS** | `apps/sim-worker/src/index.ts`: `POLL_INTERVAL_MS` ≠ daily tick; `maybeAdvanceScheduledTick` + UTC schedule; overlapping poll guard |
| DEF-002 | Unknown commands silent success | **PASS** | Unknown `simCommands.type` → `failed` with `unknown_command_type:` |
| DEF-003 | Stranded processing commands | **PASS** | `recoverStaleCommands` requeues after `STALE_COMMAND_MS` |
| DEF-004 | Campaign spend-before-log | **PASS** | Idempotency key insert first inside transaction; duplicate short-circuit |
| DEF-005 | Filing-order support bias / Math.random | **PASS** | `baselineSupportForCandidates`; sim-core tests green |
| DEF-006 | Date.now election seeds | **PASS** | Seed from world tick + constituency FNV hash |
| DEF-007 | Concurrent action overspend | **PASS** | Conditional SQL spend `spent+cost <= granted` |
| DEF-008 | Duplicated election resolution | **PASS** | `@lorsain/db/services/resolve-election`; worker + admin HTTP share it |
| DEF-009 | Partial office transitions | **PARTIAL** | Claim/rollback on failure; constituency seat replacement added — full transactional wrap / failure-injection tests still needed |
| DEF-010 | Non-proportional ballots | **PASS** | Proportional first-preference generation in `electorate.ts` + tests |
| DEF-011 | Exact-quota STV weight leak | **PASS** | Surplus=0 path; `stv.test.ts` DEF-012 case |
| DEF-012 | Floating STV ≠ rational election-math | **PASS (core)** | Exact BigInt Droop/WIG ported to `stv-exact.ts`; `countStv` delegates; 35 exact tests green. Full 2026 historical district recount still open |
| DEF-013 | Static Assembly / 2 NPCs | **PASS** | Seed verified: 530 figures, 420 occupied seats, President NPC001, Speaker NPC002; live `/assembly` |
| DEF-014 | PM / parliamentary Phase 3 roadmap | **PASS (docs)** | Roadmap + canon recon: presidential system; no PM |
| DEF-015 | Presidential term 4 vs 5 | **PASS** | `presidentialTermYears: 5` → 60 ticks; Assembly remains 48 |
| DEF-016 | Public GitHub repo | **BLOCKED** | Documented; stakeholder must restore private visibility — agent must not change it |

## Production acceleration safeguards

- `NODE_ENV=production` + `DEV_FAST_ELECTIONS=true` → worker exits
- `ALLOW_ACCELERATED_TICKS=true` in production → worker exits
- Manual ticks require non-prod or `ALLOW_ADMIN_MANUAL_TICKS=true`

## Canonical world

- Content: `packages/content/terena/*` + `starting-figures.ts`
- Seed: imports all starting figures, builds 420 `assembly_seats` from 2026 STV winners, party memberships, President + Speaker office holders
- QA fixtures renamed with `QA_FIXTURE_*` ids — not canon identities
- Migration: `packages/db/drizzle/0005_phase2b_assembly.sql`

## Legislature (Phase 2C slice started)

- `apps/web/src/lib/legislature.ts`: introduce → open vote → cast → NPC votes → resolve → presidential sign/return
- Provisions-only mechanical effects; narrative body is non-binding
- UI: `/assembly/bills`, `/assembly/bills/[id]`
- Broader committee/debate/whip UI still incomplete

## Tests run (this session)

```
pnpm --filter @lorsain/sim-core test  → 25/25 pass
pnpm --filter @lorsain/content test   → starting-figures + prior suites
```

## Still required before Phase 2 completion

1. ~~Migrate + seed against a real Postgres instance; verify 420 occupied seats.~~ Done locally.
2. Recount canonical 2026 Assembly district fixtures against `countStvExact` (port complete; historical parity still open).
3. Concurrent resolution + campaign race integration tests against DB.
4. Concept D visual rebuilds (agenda, campaign map, messages, results) + screenshots.
5. Integrated multiplayer lifecycle demo (two humans + NPCs).
6. `PHASE2C_LEGISLATIVE_REPORT.md` + revised `PHASE2_COMPLETION_REPORT.md`.
7. Stakeholder action on repository visibility.

## Repository visibility reminder

The approved development posture is **private**. The independent review reported the GitHub repository as public. Restore intended visibility in GitHub settings. Do not invite external alpha testers until email, staging, secrets, moderation, backups, and authorization gates pass.
