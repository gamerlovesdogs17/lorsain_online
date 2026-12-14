# Phase 9 — Interest-group runtime

**Status:** Runtime endorsements landed (catalogue + DB + tick + player API). Legislative response helpers exist; full bill-hook news TBD.

## Catalogue

`packages/sim-core/src/interest-groups.ts` — five Terena organisations with issue leans and influence weights.

## Runtime

| Piece | Location |
| --- | --- |
| Decision helpers | `interest-group-runtime.ts` |
| Authoritative service | `interest-group-runtime-authoritative.ts` |
| Table | `interest_group_endorsements` (migration `0022_phase9_political_ecosystem`) |
| Player API | `POST /api/commands/request-interest-group-endorsement` |
| Agenda UI | `InterestGroupsPanel` |
| NPC tick | `runInterestGroupTickPass` from `runProcessingTickNpcPass` |
| Campaign | `interestGroupCampaignIntensityMul` |

## Rules

- Endorse/decline from ideology alignment vs group lean
- Standing recognition slightly lowers endorse threshold (bounded)
- Duplicate requests return prior decision (not farmable)
- NPC pass evaluates high-influence groups for a small NPC sample per tick

## Not yet

- Rich org dossier pages with legislative histories
- Direct volunteer/fund transfers from orgs
- Economic-shock reactive priority shifts
