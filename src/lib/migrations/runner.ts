// Migration runner.
//
// Walks the registry in order, skips migrations whose marker exists in the
// `migrationsRun` collection, runs the rest, and writes a marker on success.
// `--only` and `--from` narrow the run set; `--force` (with `--only`) re-runs
// an idempotent migration even if its marker exists.
//
// Applying migrations also takes the world upgrade lease and journals progress
// in the preserved upgrade gate documents. A failed migration records a
// blocking failure state and never writes a success marker; concurrent runners
// wait for the single lease, and an interrupted run requires explicit recovery.

import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import type { Migration, MigrationMarker, MigrationResult } from "./types";
import { migrationsRunCollection } from "@/lib/db/repositories/migrationsRun";
import { runtimeConfig } from "@/lib/config/runtime";
import {
  acquireUpgradeLock,
  DEFAULT_TURN_DRAIN_WAIT_MS,
  DEFAULT_UPGRADE_LOCK_LEASE_MS,
  DEFAULT_UPGRADE_LOCK_WAIT_MS,
  readUpgradeState,
  releaseUpgradeLock,
  startUpgradeLeaseHeartbeat,
  waitForActiveTurnDrain,
  WORLD_SCHEMA_VERSION,
  writeUpgradeState,
  type WorldUpgradeFailureRecord,
  type WorldUpgradeStateDocument,
} from "./upgradeGate";

export interface RunOpts {
  migrations: Migration[];
  dryRun: boolean;
  /** Only run migrations whose id appears in this list. Preserves registry order. */
  only?: string[];
  /** Run from this id onward (inclusive). Mutually exclusive with `only`. */
  from?: string;
  /**
   * Re-run even if a marker exists. Only takes effect with `only` — never
   * forces a re-run during a normal full pass (too easy to footgun).
   */
  force?: boolean;
  /** Operator identity recorded in the upgrade journal; a random id otherwise. */
  ownerId?: string;
  appVersion?: string | null;
  codeRevision?: string | null;
  lockLeaseMs?: number;
  lockWaitMs?: number;
  /** How long to wait for an in-flight turn to release its lock before starting. */
  turnDrainWaitMs?: number;
  /** Allow taking over an upgrade whose previous holder left it running. */
  recoverInterrupted?: boolean;
  /** Allow retrying a non-idempotent migration after it failed. */
  recoverFailed?: boolean;
}

export interface RunSummary {
  ranIds: string[];
  skippedIds: string[];
  results: Record<string, MigrationResult>;
  dryRun: boolean;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function buildRunningState(
  prior: WorldUpgradeStateDocument | null,
  input: {
    ownerId: string;
    migrationId: string;
    appVersion: string | null;
    codeRevision: string | null;
    startedAt: Date;
    now: Date;
  }
): WorldUpgradeStateDocument {
  const state: WorldUpgradeStateDocument = {
    _id: "__upgrade_state__",
    kind: "upgrade_state",
    markerVersion: 1,
    status: "running",
    ownerId: input.ownerId,
    activeMigrationId: input.migrationId,
    startedAt: prior?.status === "running" && prior.startedAt ? prior.startedAt : input.startedAt,
    updatedAt: input.now,
    completedAt: null,
    failedAt: null,
    error: null,
    appVersion: input.appVersion,
    codeRevision: input.codeRevision,
    lastFailure: prior?.lastFailure ?? null,
  };
  if (typeof prior?.worldSchemaVersion === "number") {
    state.worldSchemaVersion = prior.worldSchemaVersion;
  }
  return state;
}

async function runWithoutJournal(
  db: Db,
  ordered: Migration[],
  opts: RunOpts,
  summary: RunSummary
): Promise<RunSummary> {
  for (const migration of ordered) {
    const existing = await migrationsRunCollection<MigrationMarker>(db).findOne({
      _id: migration.id,
    });
    const forcedRerun = opts.force === true && opts.only?.includes(migration.id) === true;
    if (existing != null && !forcedRerun) {
      summary.skippedIds.push(migration.id);
      continue;
    }
    const result = await migration.execute(db, { dryRun: opts.dryRun });
    summary.results[migration.id] = result;
    summary.ranIds.push(migration.id);
  }
  return summary;
}

export async function runMigrations(db: Db, opts: RunOpts): Promise<RunSummary> {
  const summary: RunSummary = { ranIds: [], skippedIds: [], results: {}, dryRun: opts.dryRun };
  const ordered = selectMigrations(opts);
  // Validate the entire selection before executing any migration. A bad later
  // entry must not leave an earlier migration applied on a rejected request.
  if (opts.force) {
    const unsafe = ordered.find((migration) => !migration.idempotent);
    if (unsafe) throw new Error(`Cannot force non-idempotent migration: ${unsafe.id}`);
  }
  if (ordered.length === 0 || opts.dryRun) {
    return runWithoutJournal(db, ordered, opts, summary);
  }

  const ownerId = opts.ownerId ?? `migrator-${randomUUID()}`;
  const appVersion = opts.appVersion ?? runtimeConfig.npmPackageVersion() ?? null;
  const codeRevision = opts.codeRevision ?? runtimeConfig.codeRevision() ?? null;
  const leaseMs = opts.lockLeaseMs ?? DEFAULT_UPGRADE_LOCK_LEASE_MS;
  const startedAt = new Date();

  await acquireUpgradeLock(db, {
    ownerId,
    migrationIds: ordered.map((migration) => migration.id),
    leaseMs,
    waitMs: opts.lockWaitMs ?? DEFAULT_UPGRADE_LOCK_WAIT_MS,
    appVersion,
    codeRevision,
  });

  let leaseHeartbeat: ReturnType<typeof startUpgradeLeaseHeartbeat> | null = null;
  try {
    await waitForActiveTurnDrain(db, {
      waitMs: opts.turnDrainWaitMs ?? DEFAULT_TURN_DRAIN_WAIT_MS,
    });
    leaseHeartbeat = startUpgradeLeaseHeartbeat(db, ownerId, leaseMs);
    const priorState = await readUpgradeState(db);
    if (
      priorState &&
      typeof priorState.worldSchemaVersion === "number" &&
      priorState.worldSchemaVersion > WORLD_SCHEMA_VERSION
    ) {
      throw new Error(
        `World schema v${priorState.worldSchemaVersion} is newer than this application supports (v${WORLD_SCHEMA_VERSION}); refusing to run migrations with older code.`
      );
    }
    if (priorState?.status === "running" && !opts.recoverInterrupted) {
      throw new Error(
        `The previous upgrade was interrupted in another process${priorState.activeMigrationId ? ` while applying ${priorState.activeMigrationId}` : ""}. Inspect the world with --status, then rerun with --recover-interrupted to take over.`
      );
    }

    const failureOutstanding = priorState?.status === "failed" ? priorState : null;
    const failedMigrationId = failureOutstanding?.activeMigrationId ?? null;
    if (failureOutstanding && failedMigrationId) {
      const failedMigration = ordered.find((migration) => migration.id === failedMigrationId);
      if (!failedMigration) {
        throw new Error(
          `World upgrade is blocked by failed migration ${failedMigrationId}. Include that migration in the run or clear the failure explicitly before other migrations.`
        );
      }
      if (!failedMigration.idempotent && !opts.recoverFailed) {
        throw new Error(
          `Migration ${failedMigrationId} failed and is not idempotent. Inspect the partial state, then rerun with --recover-failed if it is safe to try again.`
        );
      }
    }

    for (const migration of ordered) {
      const existing = await migrationsRunCollection<MigrationMarker>(db).findOne({
        _id: migration.id,
      });
      const forcedRerun = opts.force === true && opts.only?.includes(migration.id) === true;
      if (existing != null && !forcedRerun) {
        summary.skippedIds.push(migration.id);
        continue;
      }

      await leaseHeartbeat.assertHeld();
      const migrationStartedAt = new Date();
      const runningState = buildRunningState(priorState, {
        ownerId,
        migrationId: migration.id,
        appVersion,
        codeRevision,
        startedAt,
        now: migrationStartedAt,
      });
      await writeUpgradeState(db, runningState);

      let result: MigrationResult;
      try {
        result = await migration.execute(db, { dryRun: false });
        await leaseHeartbeat.assertHeld();
      } catch (error) {
        const failedAt = new Date();
        const message = errorMessage(error);
        const lastFailure: WorldUpgradeFailureRecord = {
          migrationId: migration.id,
          error: message,
          failedAt,
        };
        try {
          await writeUpgradeState(db, {
            ...runningState,
            status: "failed",
            activeMigrationId: migration.id,
            failedAt,
            error: message,
            updatedAt: failedAt,
            lastFailure,
          });
        } catch {
          // The migration error is the primary failure. If the journal write
          // also fails, the turn gate still fails closed when it cannot read
          // the upgrade state.
        }
        throw error;
      }

      // Marker reflects actual completion, and only after execute() resolved.
      await migrationsRunCollection<MigrationMarker>(db).replaceOne(
        { _id: migration.id },
        {
          _id: migration.id,
          completedAt: new Date(),
          result,
          markerVersion: 1,
        },
        { upsert: true }
      );
      summary.results[migration.id] = result;
      summary.ranIds.push(migration.id);

      const progressAt = new Date();
      await writeUpgradeState(db, {
        ...runningState,
        status: "running",
        activeMigrationId: null,
        updatedAt: progressAt,
      });
    }

    // Complete the journal unless an earlier failure remains unresolved.
    let failureResolved =
      !failureOutstanding || !failedMigrationId || summary.ranIds.includes(failedMigrationId);
    if (!failureResolved && failedMigrationId) {
      const marker = await migrationsRunCollection<MigrationMarker>(db).findOne({
        _id: failedMigrationId,
      });
      if (marker) failureResolved = true;
    }
    if (failureResolved) {
      const now = new Date();
      const completedState: WorldUpgradeStateDocument = {
        _id: "__upgrade_state__",
        kind: "upgrade_state",
        markerVersion: 1,
        status: "completed",
        ownerId,
        activeMigrationId: null,
        startedAt:
          priorState?.status === "running" && priorState.startedAt
            ? priorState.startedAt
            : startedAt,
        updatedAt: now,
        completedAt: now,
        failedAt: null,
        error: null,
        appVersion,
        codeRevision,
        worldSchemaVersion: Math.max(
          typeof priorState?.worldSchemaVersion === "number" ? priorState.worldSchemaVersion : 0,
          WORLD_SCHEMA_VERSION
        ),
        lastRunRanIds: summary.ranIds,
        lastRunAt: now,
        lastFailure: failureOutstanding
          ? (failureOutstanding.lastFailure ?? {
              migrationId: failedMigrationId,
              error: failureOutstanding.error ?? "Migration failed",
              failedAt: failureOutstanding.failedAt ?? null,
            })
          : (priorState?.lastFailure ?? null),
        failureClearedAt: failureOutstanding ? now : (priorState?.failureClearedAt ?? null),
        failureClearedBy: failureOutstanding ? ownerId : (priorState?.failureClearedBy ?? null),
        failureClearReason: failureOutstanding
          ? "Migration succeeded on retry"
          : (priorState?.failureClearReason ?? null),
      };
      await writeUpgradeState(db, completedState);
    }
  } finally {
    leaseHeartbeat?.stop();
    await releaseUpgradeLock(db, ownerId);
  }

  return summary;
}

function selectMigrations(opts: RunOpts): Migration[] {
  if (opts.only && opts.from) throw new Error("--only and --from are mutually exclusive");
  if (opts.only && opts.only.length === 0) throw new Error("--only requires a migration id");
  if (opts.force && !opts.only) throw new Error("--force requires --only");
  if (opts.only && opts.only.length > 0) {
    const order = new Map(opts.migrations.map((m, i) => [m.id, i]));
    const unknown = opts.only.filter((id) => !order.has(id));
    if (unknown.length) throw new Error(`Unknown --only migration ids: ${unknown.join(", ")}`);
    return [...new Set(opts.only)]
      .map((id) => opts.migrations.find((m) => m.id === id))
      .filter((m): m is Migration => m != null)
      .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  }
  if (opts.from) {
    const idx = opts.migrations.findIndex((m) => m.id === opts.from);
    if (idx < 0) {
      throw new Error(`--from id "${opts.from}" not found in registry`);
    }
    return opts.migrations.slice(idx);
  }
  return opts.migrations;
}
