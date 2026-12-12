# Phase 2C Legislative Report

> Status: **PARTIAL** — vertical slice landed; not complete.  
> Date: 2026-12-11  
> Prerequisite: Phase 2B integrity items (scheduling, resolution, electorate, seats).

## Delivered

- Bill model extended: summary, structured `provisions`, vote window, threshold, tallies, presidential decision fields (`0005_phase2b_assembly.sql`).
- Server commands in `apps/web/src/lib/legislature.ts`:
  - `introduceBill` (sitting members only)
  - `openBillVote` / `castBillVote` (unique per member/round)
  - `applyNpcVotesForOpenBill` (party + ideology lean)
  - `resolveBillVote` (canonical simple-majority threshold)
  - `presidentialReview` / `npcPresidentialDecision` (sign or return; provisions → `world_state.metadata.policyState`)
- UI: `/assembly/bills`, `/assembly/bills/[id]` document-style detail
- Live Assembly links to legislation

## Explicit design rules enforced

- Narrative bill text does **not** create hidden mechanical effects.
- Only structured `provisions[]` mutate policy state on enactment.
- President is the executive actor (no Prime Minister).
- Human votes are not auto-overridden by whip (whip UI deferred).

## Not yet complete

| Item | Status |
|------|--------|
| Committees / referral / amendments | DEFERRED |
| Debate / moderated discussion per bill | DEFERRED (messages exist globally) |
| Constitutional override exact % from canon | PLACEHOLDER threshold |
| Whip recommendations UI | DEFERRED |
| Full multiplayer lifecycle E2E demo | PENDING |
| Populated visual QA screenshots | PENDING |
| Policy levers catalog from original Lorsain | PARTIAL (generic lever/delta) |

## Classification

| Requirement | Result |
|-------------|--------|
| Eligible bill introduction | PASS (code) |
| Unauthorized introduction rejection | PASS (code) |
| Concurrent voting / duplicate prevention | PASS (unique index) |
| Threshold resolution | PASS (simple majority) |
| Presidential signature / return | PASS (code) |
| Policy state consequences | PASS (metadata foundation) |
| Committee progression | DEFERRED |
| Amendment versioning | DEFERRED |
| Historical roll call UI polish | PARTIAL |

Stop for stakeholder review before Phase 3 executive gameplay.
