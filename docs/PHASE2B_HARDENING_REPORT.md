# Phase 2B Hardening Report

> Status: **SUBSTANTIALLY COMPLETE** for integrity/canon mathematics; full Phase 2 certification still blocked by remaining 2C visual/lifecycle/perf items.  
> Date: 2026-12-11  
> Related: [ASSEMBLY_2026_RECOUNT.md](qa/phase2b/ASSEMBLY_2026_RECOUNT.md) · [CONCURRENCY_AND_FAILURE.md](qa/phase2b/CONCURRENCY_AND_FAILURE.md)

**Do not begin Phase 3. Do not invite external testers.**

## Finding register

| ID | Finding | Status | Evidence |
|----|---------|--------|----------|
| DEF-001 | Worker advances world every poll | **PASS** | Poll ≠ daily UTC tick |
| DEF-002 | Unknown commands silent success | **PASS** | Fail unknown types |
| DEF-003 | Stranded processing commands | **PASS** | Requeue by `claimedAt` lease |
| DEF-004 | Campaign spend-before-log | **PASS** | Idempotency-first transaction |
| DEF-005 | Filing-order / Math.random | **PASS** | Baseline rebuild |
| DEF-006 | Date.now seeds | **PASS** | World tick + constituency hash |
| DEF-007 | Concurrent action overspend | **PASS** | Conditional SQL + dual-connection test |
| DEF-008 | Duplicated election resolution | **PASS** | Shared service |
| DEF-009 | Partial office transitions | **PASS** | Single finalization txn + failure injection |
| DEF-010 | Non-proportional ballots | **PASS** | Proportional generation |
| DEF-011 | Exact-quota STV leak | **PASS** | Exact rational port |
| DEF-012 | Floating ≠ rational election-math | **PASS** | `countStvExact` + **48/48 historical recount** |
| DEF-013 | Static Assembly / 2 NPCs | **PASS** | 420 seats seeded; live page |
| DEF-014 | PM roadmap vs canon | **PASS** | Docs + presidential path |
| DEF-015 | Presidential term 4 vs 5 | **PASS** | 5y / 60 ticks |
| DEF-016 | Public GitHub repo | **BLOCKED** | Stakeholder must restore private |

## Historical recount

**PASS** — all 48 constituencies; national seats LAB 128 / NU 110 / CR 69 / GRN 41 / RL 35 / PM 29 / IND 8.  
See `docs/qa/phase2b/ASSEMBLY_2026_RECOUNT.md`.

## Atomic resolution

Claim/lease → pure count → single institutional transaction. Injected failures after claim and mid-write leave prior seat state intact. Dual-connection race: exactly one success.

## Still open for Phase 2 completion

- Multi-process worker harness; 500-campaign load test (**DEFERRED** this pass)
- Full visual QA screenshots + production perf re-measure
- Full two-human HTTP lifecycle demo
- Stakeholder repo visibility

## Tests (this pass)

```
@lorsain/sim-core assembly-2026-recount → PASS
@lorsain/content → 21 passed
@lorsain/db → 20 passed (integrity + concurrency)
```
