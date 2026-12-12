# Phase 2C Legislative Report

> Status: **PASS** for authoritative legislature + player-facing legislative loop.  
> Updated: 2026-12-12

## Authoritative machine

| Concern | Status | Verification |
|---------|--------|--------------|
| Override only after presidential return | **PASS** | `openLegislativeVote` enforces returned status; unused `expectedStatus` fixed |
| Vote creation concurrency | **PASS** | FOR UPDATE / single-open guard inside transaction |
| Bill version integrity | **PASS** | Votes bind `billVersion`; NPC eval uses version provisions; amendments create versions |
| Legislative authority on endpoints | **PASS** | Speaker/admin gates for referral/report/schedule/open; sitting for vote/amend/debate; whip roles; president for review |
| NPC president never overrides human | **PASS** | Integrity test + `npcPresidentialDecision` guard |
| Concurrent sign/return | **PASS** | Exactly one outcome integrity test |
| Ballot finalization / idempotent enactment | **PASS** | Ledger exactly-once; re-sign does not duplicate |
| Deterministic override lifecycle | **PASS** | Passage → return → override → enact fixture (must reach branch) |
| Failed passage / failed override coverage | **PASS** | Integrity + lifecycle extras |

## Player-facing UI

| Surface | Status |
|---------|--------|
| Bill introduction + provisions | **PASS** |
| Committee refer/report, floor schedule, open vote | **PASS** (Speaker/admin) |
| Amendment + debate + whip + cast ballot | **PASS** |
| Presidential sign/return | **PASS** |
| Override vote | **PASS** |
| Roll call + history + document nav | **PASS** |
| Unavailable actions explained | **PASS** |

## Integrated lifecycle

Two-human authenticated HTTP lifecycle: **20/20 PASS**  
Evidence: `docs/qa/phase2/final/TWO_HUMAN_LIFECYCLE.md`

## Explicit non-claims

- NPCs do not autonomously introduce legislation.
- Ordinary players cannot perform Speaker/presidential actions via raw endpoints.
