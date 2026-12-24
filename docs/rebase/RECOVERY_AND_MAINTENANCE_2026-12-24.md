# Interrupted-turn recovery and maintenance custody (2026-12-24)

Scope: turn recovery rules, cooperative worker stop, and authoritative maintenance admission. No preserved world, port 3019 database or horizon database was modified.

## What the Turn 142 evidence showed

The prior final-horizon workers were killed by the execution-session limit while several concurrent phases were in flight. The next invocation resumed Turn 142, skipped the 115 phases that had completed, and marked six interrupted phases as not rerunnable: `countryElections`, `demographicEffects`, `frontierRaces`, `internationalOrganizations`, `justiceActionReset` and `leadershipPartyEligibility`. The turn committed `INCOMPLETE` with six error steps and failed qualification health.

The engine already had the right shape: durable phase statuses, a resume gate that never repeats completed phases, fail-closed classification for unknown interrupted phases, and an optional rerun-safe allow list used from resilience stage 2. The qualification worlds ran at stage 0 because `gameConfig.turnResilienceStage` and `AHD_TURN_RESILIENCE_STAGE` were unset. At stage 0 an interrupted non-skippable phase is carried as failed and the turn commits incomplete; at stage 1 or higher the same condition holds the turn for repair instead.

## Recovery changes

- Added four phases from the Turn 142 incident to `RERUN_SAFE_WHEN_INTERRUPTED` in `src/lib/turn/rules/interruptedPhases.ts`, each with its safety argument:
  - `frontierRaces`: the whole phase runs inside one Mongo transaction with guarded winner and licence claims.
  - `justiceActionReset`: one conditional update stamps `lastJusticeActionAccrualTurn` with the increment.
  - `demographicEffects`: state demographic writes and the era checkpoint each use `withTurnValueSettlement`, which stores the receipt in the same transaction; replay returns the stored result.
  - `leadershipPartyEligibility`: vacancy reconciliation checks current party membership and opens a race only when none is active.
- At resilience stage 2 (`rerunSafeAt`), `validateLockedResume` removes these phases from the interrupted set, so the resume executes them again through `runPhase` instead of skipping them. Their phase-start write still lands before the callback runs, and a second crash carries the same classification. Because sim sandbox worlds accept the environment stage, `scripts/rebase/terena-living-world-horizon.mts` now sets `AHD_TURN_RESILIENCE_STAGE=2`; earlier horizon runs left `turnResilienceStage` unset, so this capability was inactive there. Non-horizon workers need the same variable with `gameConfig.simSandbox` true.
- Updated the allow-list test to discover wave-array phases such as `justiceActionReset`, and extended its expected list.
- Added `src/lib/turn/turnLoopStop.ts`: `installTurnWorkerStopHandlers()`, `requestTurnLoopStop()`, `isTurnLoopStopRequested()`, `turnLoopStopReason()` and `resetTurnLoopStop()`. A signal only sets a flag; the in-progress turn finishes and commits normally. `processTurnImpl` returns a skipped result when the flag is already set, so no new turn starts.
- Worker script interface (not modified here because another workstream owns `scripts/rebase/terena-living-world-horizon.mts`): import `installTurnWorkerStopHandlers` and `isTurnLoopStopRequested` from `@/lib/turn/turnLoopStop`, call `installTurnWorkerStopHandlers()` once at worker start, check `isTurnLoopStopRequested()` in the loop before each `processTurn`, and keep `--max-turns` as a second committed-turn boundary. Set `AHD_TURN_RESILIENCE_STAGE=2` (and the equivalent Living World config) so the four replay-safe phases rerun after a mid-turn kill.

## Still not replay-safe

`countryElections` (contains Terena election, political activity and NPC parity entries with mixed guarded and additive writes) and `internationalOrganizations` (resolves proposals and charges dues and tribute) are intentionally not on the rerun-safe list. Interrupting either at stage 2 still leaves the turn held for repair, and at stage 0 marks the turn incomplete. Making those two phases replayable needs per-entry receipts or transactional wrapping of each entry, which was not attempted in this pass. No new automatic repair command was added; the existing consistent recovery path remains restore from a verified backup or native reset.

## Maintenance custody

Added `src/lib/admin/worldMaintenanceCustody.ts` with durable coordination documents in the existing `counters` collection:

- **Exclusive lease** (`_id: "worldMaintenanceLease"`): kind (`backup`, `reset` or `restore`), owner, lease id and expiry, claimed by compare-and-set and reclaimable after expiry. A second active lease is refused.
- **Mutation tickets** (`mutation:<uuid>`, kind `worldMutationTicket`): registered before a mutation runs, with an expiry. A ticket is admitted only when no lease is live and `gameState.resetAdmissionId` is clear; it is deleted in `finally`. Expired tickets are ignored, so a killed request cannot block maintenance forever.
- **Drain on admission**: after writing the lease, `acquireWorldMaintenanceLease` waits for live tickets to disappear (default 8 s, 25 ms poll). On timeout it releases its own lease and throws `WorldMaintenanceBusyError`, so no stale lock remains.
- **Backup exclusion**: `terenaBackup` omits custody documents from snapshots, digest entries and document counts. The lease and tickets therefore do not change `worldDigest` or break the reset-versus-backup stale check.

Integration:

- `withWorldResetAdmission` now also acquires the maintenance lease after the `resetAdmissionId` claim (kind `reset`, or `backup` when `touchState: false`), waits for in-flight tickets admitted before the claim, and releases the lease before clearing `resetAdmissionId` in `finally`. Nested calls that pass an existing reservation keep using the outer lease. New options: `custodyKind`, `drainTimeoutMs`, `leaseTtlMs`.
- `loadWorldWriteSnapshot` (used by the proxy gate) now reports an active maintenance lease as `resetAdmissionId: "maintenance-lease:<kind>"`, so HTTP writes receive the existing 409 `world_reset_in_progress` response even if only an expiring lease remains. Reads, login and admin auth paths keep their previous behavior.
- `withAtomicEconomicCommand` wraps its transaction in `withWorldMutationCustody` when not already inside a bound session, returning 409 with the custody message when maintenance is active. This covers the 49 economic routes that use the helper.
- Direct scripts using `createTerenaResetBackup` or `resetTerenaNativeWorld` inherit lease and drain through `withWorldResetAdmission`. `restoreTerenaBackupDirectory` does not acquire the lease or drain; it relies on the verified backup and the refusal to restore into a non-empty target. Wrapping restore in maintenance custody is a remaining gap. Other scripts can call `withWorldMutationCustody(db, work)`; raw direct MongoDB writes that bypass both helpers are still not intercepted.

## Checks run

- `npx vitest run src/lib/admin/worldMaintenanceCustody.test.ts src/lib/admin/resetAdmission.test.ts src/lib/turn/rules/interruptedPhases.test.ts src/lib/admin/terenaBackup.test.ts` — 27 tests passed after fixing the wave-phase discovery test.
- `npx vitest run src/lib/turn/rules/interruptedPhases.test.ts src/simulation/engine/turnPhaseResumeResults.test.ts src/simulation/engine/turnResumeHold.test.ts src/lib/admin/worldMaintenanceCustody.test.ts` — 60 tests passed.
- `npx vitest run src/lib/admin/worldWriteAdmission.test.ts src/lib/api/withAtomicEconomicCommand.test.ts src/lib/admin/terenaResetRules.test.ts` — 22 tests passed.
- `npm run typecheck` — all five partitions exit 0.
- ESLint on changed files — 0 errors, 1 pre-existing warning in `terenaBackup.ts` (`documents` unused in restore code).

## Not verified / next steps

- No real-Mongo concurrency run and no full kill-restart turn rehearsal were executed here; the new drain and lease tests use the transactional in-memory database. The parent should run the lifecycle script (`scripts/rebase/terena-lifecycle-qualification.mts`) and a disposable interrupted-turn drill before relying on the fencing in hosted operation.
- `countryElections` and `internationalOrganizations` remain fail-closed gaps described above.
- Only routes using `withAtomicEconomicCommand` carry mutation tickets; the remaining mutating routes still rely on the proxy pre-handler gate. Wrapping the remaining route families or moving admission into shared route helpers is the next step for full in-flight protection.
