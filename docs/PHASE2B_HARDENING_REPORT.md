# Phase 2B Hardening Report

> Status: **PASS** for integrity / canon mathematics / concurrency harnesses.  
> Updated: 2026-12-12

## Scope preserved

- Exact rational STV + historical 2026 recount (48/48)
- Canonical 420 Assembly seats; 530 political figures
- Presidential 5y / Assembly 4y
- Shared `resolveElection` claim → finalize transaction
- Campaign action idempotency and spend concurrency
- Failure injection + dual-connection races

## Final harness status

| Item | Status | Evidence |
|------|--------|----------|
| Historical recount | **PASS** | sim-core recount tests |
| Election claim races | **PASS** | `resolve-election.integrity.test.ts` |
| Campaign concurrency | **PASS** | `concurrency.integrity.test.ts` + load test |
| Dual OS-process workers | **PASS** | `docs/qa/phase2/final/DUAL_WORKER.md` |
| 500 campaign load | **PASS** | `docs/qa/phase2/final/CAMPAIGN_LOAD.md` |
| Failure injection | **PASS** | resolve-election integrity |

## Classification notes

- Dual-worker uses isolated DB `lorsain_dual_worker` (does not corrupt main world).
- Campaign load stresses `runCampaignAction` with 500 requests (bounded in-flight against postgres.js pool). Correctness and performance reported separately; both PASS on the recorded run.
