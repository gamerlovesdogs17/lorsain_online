# Persistent-world upgrade safety (Stage 7–8)

Lorsain worlds are long-lived multiplayer databases. Code updates must preserve players, characters, institutions, finances, elections, history, the current turn and the paused/active state. This document describes the upgrade gate, the supported operator procedure, failure recovery, the evidence from the isolated acceptance scenario and the remaining limits.

## Stage 8 upgrade acceptance

`scripts/rebase/verify-upgrade-acceptance.mts` now runs 27 checks on isolated clones of the preserved Stage 6 world. Report: `docs/rebase/evidence/terena-stage8-upgrade-acceptance-20261223.json`. In addition to clone/backup/restore, index migrations, maintenance gate, failure and interruption recovery, and post-recovery turns, it verifies that the upgrade preserves `terenaPoliticalAutonomyEnabled`, an NPC-authored `nppEndorsements` record with `source: "npc"`, and that the new derived-telemetry retention policies (`economicVitalSigns`, `gameHealthSnapshots`: 720-turn window, 1-in-12 downsample, archive-before-delete) are registered and dry-run safely without deleting or archiving authoritative history. `runRetention` still refuses destructive archive/delete without the private R2 retention bucket; local acceptance is dry-run only.

## Existing foundations

- `src/lib/migrations/registry.ts` lists versioned migrations. Each entry has a stable id, description and idempotent `run(db, { dryRun })` implementation. Migration markers live in `migrationsRun`.
- `src/lib/migrations/startupMigrations.ts` runs only the explicit startup allowlist during instrumentation startup (`2026-12-22-terena-history-read-indexes` adds the Stage 7 read indexes using idempotent index creation, and `2026-12-22-terena-npp-native-political-records` backfills native Terena political backgrounds on opening NPP records). It never runs the full registry.
- Fresh-world initialization (reset-and-seed, bootstrap and admin world creation) is separate from upgrades. Upgrade code never resets a world and never rewrites live default records.
- Existing backup verification remains in place. Production should use `mongodump`/`mongorestore`; in this local environment those binaries are not installed, so the isolated acceptance scenario used the application-level full EJSON NDJSON snapshot restore (`src/lib/backup/*`).

## Upgrade gate and concurrency

`src/lib/migrations/upgradeGate.ts` stores coordination documents in `migrationsRun` under reserved ids that can never be mistaken for migration markers:

| Id                  | Purpose                                                                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `__upgrade_lock__`  | One migration runner lease with owner id, timestamps, expiry and optional migration ids, app version, revision, host and pid.             |
| `__upgrade_state__` | Running, failed or completed upgrade journal with active migration id, last run ids, failure detail and the stamped world schema version. |
| `__maintenance__`   | Explicit operator maintenance switch with reason, actor and timestamps.                                                                   |

Rules enforced by the gate:

- `WORLD_SCHEMA_VERSION = 1`. A world stamped with a newer schema than the running code blocks turns (`schema_too_new`) instead of letting older code mutate it. Legacy worlds without a stamp are accepted as schema 1.
- A running upgrade lease blocks turn processing (`upgrade_in_progress`) while another runner holds a live lease.
- An expired lease from a crashed runner is reported as `upgrade_interrupted` and blocks turns until an operator completes explicit recovery. A second application instance cannot take over an unexpired lease.
- A failed migration records failure in the upgrade journal, writes no success marker and blocks turns (`upgrade_failed`).
- Maintenance mode blocks turns (`maintenance`) without advancing the world until it is ended.
- `worldUpgradeTurnRefusal` fails closed: if the journal cannot be read, turns are refused rather than risking mutation.
- `src/lib/turnSystem.ts` calls the gate before taking the turn lock **and rechecks it after acquiring the lock**. If a migration takes the lease in between, the turn releases its lock cleanly and refuses instead of writing alongside the migration.
- The migration runner waits for any active native turn lock to drain before journaling or executing a migration (`waitForActiveTurnDrain`), closing the opposite race where a migration begins while a turn is still processing.
- The runner heartbeats its upgrade lease during long migrations and checks lease ownership before executing and before writing each success marker. A stale runner that loses its lease aborts without committing a marker, which fences it against a newer recovery runner.
- Player mutation routes that use `rejectDuringTurn` and `/api/actions/execute` also consult the upgrade gate, so maintenance, a failed upgrade or an active migration blocks ordinary gameplay mutations as well as turns.

## Runner and operator controls

`src/lib/migrations/runner.ts` applies registry migrations under the lease, writes the journal and markers, records failures, supports dry runs and verifies marker completion before marking success. `scripts/run-migrations.ts` exposes the operator CLI:

```bash
npm run migrate                    # apply all pending migrations
npm run migrate:dry-run            # show what would run, no writes
npx tsx scripts/run-migrations.ts --status
npx tsx scripts/run-migrations.ts --only=<id> --dry-run
npx tsx scripts/run-migrations.ts --only=<id> --recover-interrupted
npx tsx scripts/run-migrations.ts --only=<id> --recover-failed
npx tsx scripts/run-migrations.ts --maintenance-on --reason="schema cutover"
npx tsx scripts/run-migrations.ts --maintenance-off
npx tsx scripts/run-migrations.ts --clear-failure --reason="manual repair verified"
```

`GET/POST /api/admin/migrations/world-status` is the guarded staff API (`withAdminRoute`). `GET` returns the gate, lock, maintenance, schema and registry state. `POST` supports `maintenance-on`, `maintenance-off` and `clear-failure` with a required reason, writes an audit entry (`world_maintenance_enabled`, `world_maintenance_disabled`, `world_upgrade_failure_cleared`) and returns 409 when there is no failure to clear. The admin Migrations panel (`/control/diagnostics/migrations`) shows the real gate, journal, lock, maintenance and registry state, offers maintenance and clear-failure actions, and gives the recovery CLI instructions. Authorized staff (admin, moderator, junior developer) reach `/control` from the navbar; ordinary players do not see the entry and receive 401/403 from the admin API.

## Supported deployment and upgrade procedure

1. **Back up first.** Take a full database snapshot of the persistent world and verify it can be read. Do not continue if the backup cannot be verified.
2. **Separate fresh worlds from existing worlds.** Never run reset-and-seed against a persistent world. Fresh initialization uses the normal bootstrap path.
3. **Stop turn processing for the cutover.** Put the world in maintenance mode (CLI or admin panel) or stop the web and turn-worker processes so no turn starts during the upgrade. The gate refuses turns if a runner is active.
4. **Inspect first.** Run `--status` and `--dry-run`. Review pending migration ids and confirm the code revision.
5. **Apply.** Run `npm run migrate` with the new application version. The runner takes the lease, journals the active migration, applies it idempotently and stamps the world schema version only after success.
6. **Restart the processing environment.** Restart web and turn workers on the new version. Release maintenance mode. Confirm the gate shows turns allowed and process one native turn.
7. **Re-run to verify idempotency.** A second `npm run migrate` run must be a marker-gated no-op.
8. **Rollback caution.** Rolling back application code does not reverse a database migration. Prefer backward-compatible migrations (additive fields, indexes, optional reads). If a rollback is required, restore the verified backup or provide an explicit reverse migration; older code refuses a world with a newer schema stamp.

## Failure and interruption recovery

- **Failed migration.** Turns stay blocked. Read the error in `--status` or the admin panel. Repair the cause or restore the backup. For a retryable failure, use `--only=<id> --recover-failed` or `--clear-failure --reason="..."` only after manual verification, then re-run the migration and confirm one native turn.
- **Interrupted runner.** Once the dead runner's lease expires, the gate reports `upgrade_interrupted`. Inspect the world and journal, then use `--only=<id> --recover-interrupted` to take over and complete the migration. Turns remain blocked until recovery succeeds. A runner whose lease was lost aborts before writing a marker, so it cannot commit stale work after takeover.
- **Partial deployment / version mismatch.** Because the gate is stored in the world database, an old process cannot process turns against a failed, interrupted or newer-schema world. Keep a single migration runner and wait for its lease before starting another.
- **Turn interruption.** Existing turn-lock ownership and phase journals recover or refuse turns as before; the upgrade gate runs before the lock and is rechecked after lock acquisition. The runner waits for an active turn lock to drain, and the turn heartbeat/lease heartbeat prevent a healthy long-running operation from being mistaken for a stale holder.

## Verification

- **Upgrade acceptance scenario (23 checks, passed).** `scripts/rebase/verify-upgrade-acceptance.mts` ran against an isolated clone of preserved stage6 world `lorsain-2-dev-terena-processing-internal-alpha-stage6-20261222` (`lorsain-2-dev-terena-processing-living-world-upgrade-a1`, 3 native turns), with evidence in [terena-stage7-upgrade-acceptance-20261222.json](evidence/terena-stage7-upgrade-acceptance-20261222.json). It covers: isolated clone and full-document baseline; pre-existing players and characters; full EJSON backup and restore over every collection and document; dropping and rebuilding the restored copy; applying the history-index migration and checking all three new indexes (`elections_history_country_status_endTurn`, `civilSocietyCivicEvents_history_country_status_endTurn`, `civilSocietyOrganizations_country_status`); turns allowed and schema stamped after upgrade; preservation of players, characters, parties, elections, officials, organizations and history; current turn preservation; idempotent re-run; turn-system restart; maintenance mode refusing turns without advancing the world and lifting cleanly; subsequent native turn success; a failed migration recording failure, writing no marker and blocking turns; a fixed migration clearing failure and restoring processing; interrupted-upgrade blocking and explicit recovery; healthy turns after recovery; and stable user and character identities through upgrade and recovery.
- **Focused tests.** Migration runner and upgrade-gate suites passed earlier (31 tests) along with startup-migration tests (8 tests). The history-index migration is covered by the acceptance run above.
- **Interactive browser check.** The Stage 7 Playwright acceptance exercises the guarded staff API: ordinary player access refused, staff status read, audited maintenance-on and maintenance-off and the `/control/diagnostics/migrations` panel. Targeted runner/gate/route tests additionally cover the post-lock and maintenance refusal paths.

## Remaining limits

- Local verification used the application-level EJSON snapshot restore instead of `mongodump`/`mongorestore`; production must verify its own backup/restore tooling.
- Startup migrations remain an explicit allowlist. New schema changes must be added deliberately to the allowlist or applied through the operator migration procedure.
- The gate protects world mutation; it is not a blue/green deployment orchestrator. Operators still have to coordinate web and worker restarts and should use maintenance mode during cutover. Application code that predates the upgrade gate cannot be forced to respect the lease, so stop old web and worker processes before applying migrations.
- Routes that do not use the shared turn guard or action endpoint must still be reviewed before release; maintenance is not a network-level write freeze for arbitrary future routes. Startup migrations remain outside the upgrade lease and run only the idempotent startup allowlist.
- Rolling back to older code against an upgraded schema is intentionally blocked; reverse migrations or a verified restore are required.
- World schema versioning is at v1. There is no multi-version forward migration catalogue yet beyond the registered entries.
