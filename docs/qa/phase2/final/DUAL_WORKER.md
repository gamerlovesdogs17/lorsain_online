# Dual OS-process worker harness — Phase 2 evidence

**Overall:** PASS  
**When:** 2026-12-12T05:06:39.335Z  
**Isolated DB:** `lorsain_dual_worker` (does not touch main `lorsain` world)  
**Checks:** 7 PASS / 0 FAIL / 0 BLOCKED

## Commands used

```powershell
# Ensure isolated DB + migrate + seed (harness does this automatically if needed)
$env:DATABASE_URL = "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_dual_worker"
node scripts/db-migrate.mjs
pnpm --filter @lorsain/db seed

# Run harness
node scripts/e2e-dual-worker.mjs
```

Optional override: `DATABASE_URL_DUAL_WORKER`.

## Workers

Two independent processes:

```text
pnpm --filter @lorsain/sim-worker exec tsx src/index.ts
# env: DATABASE_URL=<isolated> WORKER_ID=dual-a-*|dual-b-* WORKER_POLL_INTERVAL_MS=800 STALE_COMMAND_MS=2000
```

## Results

| Check | Status | Detail |
|-------|--------|--------|
| `due_daily_tick_once` | **PASS** | tick 0 → 1 (Δ=1); dual workers advanced within catch-up bound |
| `no_premature_ticks` | **PASS** | tick stayed at 1 across repeated polls with nextTickDueAt in the future |
| `concurrent_election_once` | **PASS** | election 2a3d51b9 resolved once; elected=de4d77f1; claim cleared=true |
| `legislative_vote_once` | **PASS** | vote 9dedda38 resolved once; passed=false; bill→failed |
| `interrupted_command_recover` | **PASS** | stranded processing → done (error=requeued_after_stale_processing) |
| `no_permanent_claims` | **PASS** | election 1e1af6b4 finished resolved with claims cleared after worker kill/restart |
| `restart_no_duplicate_effects` | **PASS** | election + legislative outcomes unchanged after dual-worker restart |

## Requirement mapping

| Requirement | Check id | Status |
|-------------|----------|--------|
| Due daily tick advances exactly once | `due_daily_tick_once` | PASS |
| Repeated polling does not cause premature ticks | `no_premature_ticks` | PASS |
| Concurrent election resolution → one result | `concurrent_election_once` | PASS |
| Legislative votes resolve once | `legislative_vote_once` | PASS |
| Interrupted commands recover | `interrupted_command_recover` | PASS |
| Worker termination leaves no permanent claims | `no_permanent_claims` | PASS |
| Restart does not duplicate institutional effects | `restart_no_duplicate_effects` | PASS |

## Isolation notes

- Target database name: **lorsain_dual_worker** on the same embedded Postgres host (port 54329).
- Main persistent world database `lorsain` is not modified by this harness.
- Fixtures (elections, bills, commands) are prefixed/timestamped for this run only.
