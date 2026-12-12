# Concurrency and Failure-Injection Evidence

> Date: 2026-12-11  
> Environment: embedded PostgreSQL `127.0.0.1:54329`

## Election resolution

| Scenario | Test | Result |
|----------|------|--------|
| Injected failure after claim | `resolve-election.integrity.test.ts` | PASS — status returns to `awaiting_count`; seat count unchanged |
| Injected failure mid-finalization write | same | PASS — transaction rolls back; no partial institutional state |
| Concurrent resolve (same process, Promise.all) | same | PASS — ≤1 elected success |
| Concurrent resolve (two DB connections) | `concurrency.integrity.test.ts` | PASS — exactly one elected success; status resolved |
| Idempotent retry after success | resolve integrity | PASS — `alreadyResolved` |

## Action allowance

| Scenario | Result |
|----------|--------|
| Six parallel conditional spends against grant=3 | PASS — exactly 3 succeed; spent=3 |

## Worker scheduling (unit / code)

| Scenario | Classification |
|----------|----------------|
| Poll without due tick | PASS (code: `maybeAdvanceScheduledTick` returns `not_due`) |
| Production + DEV_FAST_ELECTIONS | PASS (process exits) |
| Stale command recovery uses `claimedAt` | PASS (code updated) |
| Multi-process worker race on tick | DEFERRED — needs two OS processes harness (connection race covered for elections) |
| 500 concurrent campaign submissions load test | DEFERRED — harness not executed this pass |

## Command

```bash
DATABASE_URL=postgres://lorsain:lorsain@127.0.0.1:54329/lorsain pnpm --filter @lorsain/db test
# → 18+ tests including integrity suites
```
