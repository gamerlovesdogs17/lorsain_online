# Terena stage 8 T501 fix verification

Date: 2026-12-23
Branch: `rebase/ahd-integration`
Base evidence commit: `9f4cf0807`

## Scope

This is a targeted native verification of the T501 duplicate-key repair. It is not a new five- or ten-year qualification run. The preserved failed world `lorsain-2-dev-terena-processing-living-world-s8final-20261223` was not modified.

## Isolated clone

- Clone: `lorsain-2-dev-terena-processing-living-world-s8fix-20261223`
- Source: preserved `s8final` world (T501, 2038-06-01)
- Clone copy: 435 collections and 1,382,874 documents
- Migrations applied: `2026-12-23-speaker-candidacy-guards` and `2026-12-23-terena-assembly-institution-indexes`
  - Speaker guard migration: scanned 1 active candidacy, updated 1 guard
  - Institution index migration: created 9 indexes
- Verified `electionCandidates.unique_active_player_or_unbounded_npc_candidate` filter now includes `terenaSpeakerCandidacy: null`.
- Verified the ballot unique index and the other new institution indexes exist on the clone.

## Native turn observations

| Turn | Mode       | Result                                                                                                                               |
| ---- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 502  | diagnostic | Completed. No duplicate-key failure. Health flagged 20 governor officials as unmatched by the office integrity check.                |
| 503  | diagnostic | Completed. Same health finding.                                                                                                      |
| 504  | diagnostic | Completed with passing health, 0 failures and 0 unhealthy turns after adding the `governor` office type to `TER_CONFIG.officeTypes`. |
| 505  | diagnostic | Completed with passing health, 0 failures and 0 unhealthy turns after wiring the accountability, executive and NPC parity phases.    |

State after turn 505:

- 0 active Speaker candidacies on completed certified Assembly contests.
- 26 active Assembly candidacies remain on live contests.
- 7 active Speaker candidacies exist for the new Speaker contest.
- 0 active candidates remain on certified completed Assembly elections.
- 3 Speaker election records exist.

## Limits

The clone used `--mode=diagnostic` and two-to-four turn windows. It does not qualify a complete five-, ten- or twenty-five-year trajectory. The clone database remains local and disposable. The preserved `s8final` world and all earlier preserved worlds remain unchanged.
