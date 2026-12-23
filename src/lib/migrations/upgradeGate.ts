/**
 * Persistent-world upgrade gate and maintenance state.
 *
 * Coordination documents live in `migrationsRun` under reserved ids that
 * survive resets and never look like migration markers: `__upgrade_lock__`
 * (runner lease), `__upgrade_state__` (upgrade journal), and `__maintenance__`
 * (operator switch). Turns consult the gate before taking the turn lock, so a
 * failed upgrade, maintenance window, or newer schema blocks game mutation.
 */
import type { Db } from "mongodb";
import { migrationsRunCollection } from "@/lib/db/repositories/migrationsRun";
import { getGameStateCollection } from "@/lib/db/collections/gameState";
import { runtimeConfig } from "@/lib/config/runtime";
import { isTurnProcessingNow } from "@/lib/turn/processingLock";

type SpecialDoc = Record<string, unknown> & { _id: string };

export const UPGRADE_LOCK_ID = "__upgrade_lock__";
export const UPGRADE_STATE_ID = "__upgrade_state__";
export const MAINTENANCE_STATE_ID = "__maintenance__";
/** World schema version stamped by this application's migration runner. */
export const WORLD_SCHEMA_VERSION = 1;
export const DEFAULT_UPGRADE_LOCK_LEASE_MS = 15 * 60_000;
export const DEFAULT_UPGRADE_LOCK_WAIT_MS = 30_000;
export const DEFAULT_TURN_DRAIN_WAIT_MS = 20 * 60_000;

export interface WorldUpgradeLockDocument {
  _id: string;
  kind: "upgrade_lock";
  ownerId: string;
  acquiredAt: Date | string;
  expiresAt: Date | string;
  migrationIds?: string[];
  appVersion?: string | null;
  codeRevision?: string | null;
  host?: string | null;
  pid?: number | null;
}

export interface WorldUpgradeFailureRecord {
  migrationId: string | null;
  error: string;
  failedAt: Date | string | null;
}

export interface WorldUpgradeStateDocument {
  _id: string;
  kind: "upgrade_state";
  markerVersion?: number;
  status: "running" | "failed" | "completed";
  ownerId?: string | null;
  activeMigrationId?: string | null;
  startedAt?: Date | string | null;
  updatedAt?: Date | string | null;
  completedAt?: Date | string | null;
  failedAt?: Date | string | null;
  error?: string | null;
  appVersion?: string | null;
  codeRevision?: string | null;
  worldSchemaVersion?: number | null;
  lastRunRanIds?: string[];
  lastRunAt?: Date | string | null;
  lastFailure?: WorldUpgradeFailureRecord | null;
  failureClearedAt?: Date | string | null;
  failureClearedBy?: string | null;
  failureClearReason?: string | null;
}

export interface MaintenanceStateDocument {
  _id: string;
  kind: "maintenance";
  enabled: boolean;
  reason?: string | null;
  since?: Date | string | null;
  actor?: string | null;
  updatedAt?: Date | string | null;
  endedAt?: Date | string | null;
}

export type UpgradeGateCode =
  | "schema_too_new"
  | "upgrade_failed"
  | "maintenance"
  | "upgrade_in_progress"
  | "upgrade_interrupted";

export interface WorldUpgradeGateStatus {
  blocked: boolean;
  code?: UpgradeGateCode;
  reason?: string;
  state?: WorldUpgradeStateDocument | null;
  lock?: WorldUpgradeLockDocument | null;
  maintenance?: MaintenanceStateDocument | null;
  supportedSchemaVersion: number;
}

function toMillis(value: Date | string | null | undefined): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function truncate(value: string, limit = 300): string {
  return value.length > limit ? `${value.slice(0, limit - 3)}...` : value;
}

/**
 * Pure gate policy used by the turn refusal path and by status/report tooling.
 * A lock is active only while its lease has not expired.
 */
export function evaluateWorldUpgradeGate(input: {
  state?: WorldUpgradeStateDocument | null;
  lock?: WorldUpgradeLockDocument | null;
  maintenance?: MaintenanceStateDocument | null;
  now?: Date;
  supportedSchemaVersion?: number;
}): WorldUpgradeGateStatus {
  const now = input.now ?? new Date();
  const supportedSchemaVersion = input.supportedSchemaVersion ?? WORLD_SCHEMA_VERSION;
  const state = input.state ?? null;
  const lock = input.lock ?? null;
  const maintenance = input.maintenance ?? null;

  if (
    state &&
    typeof state.worldSchemaVersion === "number" &&
    state.worldSchemaVersion > supportedSchemaVersion
  ) {
    return {
      blocked: true,
      code: "schema_too_new",
      reason: `This world was upgraded by a newer version of Lorsain (world schema v${state.worldSchemaVersion}); this application supports up to v${supportedSchemaVersion}. Turns are blocked to protect the world.`,
      state,
      lock,
      maintenance,
      supportedSchemaVersion,
    };
  }

  if (state?.status === "failed") {
    const migration =
      state.activeMigrationId ?? state.lastFailure?.migrationId ?? "an earlier migration";
    const detail = state.error ? `: ${truncate(state.error)}` : "";
    return {
      blocked: true,
      code: "upgrade_failed",
      reason: `World upgrade failed while applying ${migration}${detail}. Turns are blocked until the migration is fixed and the upgrade completes.`,
      state,
      lock,
      maintenance,
      supportedSchemaVersion,
    };
  }

  if (maintenance?.enabled === true) {
    const detail = maintenance.reason ? `: ${truncate(maintenance.reason)}` : "";
    return {
      blocked: true,
      code: "maintenance",
      reason: `The world is in maintenance mode${detail}. Turns are blocked until maintenance is ended.`,
      state,
      lock,
      maintenance,
      supportedSchemaVersion,
    };
  }

  const lockActive = lock != null && toMillis(lock.expiresAt) > now.getTime();
  if (state?.status === "running") {
    const migration = state.activeMigrationId ? ` (${state.activeMigrationId})` : "";
    if (lockActive) {
      return {
        blocked: true,
        code: "upgrade_in_progress",
        reason: `A world upgrade is in progress${migration}. Turns are blocked until it finishes.`,
        state,
        lock,
        maintenance,
        supportedSchemaVersion,
      };
    }
    return {
      blocked: true,
      code: "upgrade_interrupted",
      reason: `The previous world upgrade was interrupted${migration ? ` while applying ${state.activeMigrationId}` : ""}. Turns are blocked until an operator completes recovery.`,
      state,
      lock,
      maintenance,
      supportedSchemaVersion,
    };
  }

  if (lockActive) {
    return {
      blocked: true,
      code: "upgrade_in_progress",
      reason: "A world upgrade is in progress. Turns are blocked until it finishes.",
      state,
      lock,
      maintenance,
      supportedSchemaVersion,
    };
  }

  return { blocked: false, state, lock, maintenance, supportedSchemaVersion };
}

function specialDocs(db: Db) {
  return migrationsRunCollection<SpecialDoc>(db);
}

export async function readUpgradeState(db: Db): Promise<WorldUpgradeStateDocument | null> {
  const row = await specialDocs(db).findOne({ _id: UPGRADE_STATE_ID });
  return (row as WorldUpgradeStateDocument | null) ?? null;
}

export async function readUpgradeLock(db: Db): Promise<WorldUpgradeLockDocument | null> {
  const row = await specialDocs(db).findOne({ _id: UPGRADE_LOCK_ID });
  return (row as WorldUpgradeLockDocument | null) ?? null;
}

export async function readMaintenanceState(db: Db): Promise<MaintenanceStateDocument | null> {
  const row = await specialDocs(db).findOne({ _id: MAINTENANCE_STATE_ID });
  return (row as MaintenanceStateDocument | null) ?? null;
}

export async function writeUpgradeState(db: Db, state: WorldUpgradeStateDocument): Promise<void> {
  await specialDocs(db).replaceOne(
    { _id: UPGRADE_STATE_ID },
    { ...state },
    {
      upsert: true,
    }
  );
}

export class UpgradeLockUnavailableError extends Error {
  readonly lock: WorldUpgradeLockDocument | null;
  constructor(message: string, lock: WorldUpgradeLockDocument | null) {
    super(message);
    this.name = "UpgradeLockUnavailableError";
    this.lock = lock;
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error != null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

async function attemptUpgradeLockAcquire(
  db: Db,
  input: {
    now: Date;
    ownerId: string;
    expiresAt: Date;
    migrationIds: string[];
    appVersion: string | null;
    codeRevision: string | null;
  }
): Promise<WorldUpgradeLockDocument | null> {
  const setFields: Omit<WorldUpgradeLockDocument, "_id"> = {
    kind: "upgrade_lock",
    ownerId: input.ownerId,
    acquiredAt: input.now,
    expiresAt: input.expiresAt,
    migrationIds: input.migrationIds,
    appVersion: input.appVersion,
    codeRevision: input.codeRevision,
    host: runtimeConfig.hostname() ?? null,
    pid: process.pid,
  };
  try {
    const acquired = await migrationsRunCollection<WorldUpgradeLockDocument>(db).findOneAndUpdate(
      {
        _id: UPGRADE_LOCK_ID,
        $or: [{ expiresAt: { $lt: input.now } }, { ownerId: input.ownerId }],
      },
      { $set: setFields },
      { upsert: true, returnDocument: "after" }
    );
    return acquired ?? null;
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    return null;
  }
}

function describeLock(lock: WorldUpgradeLockDocument | null): string {
  if (!lock) return "another process";
  const host = lock.host ? ` on ${lock.host}` : "";
  const pid = lock.pid ? ` (pid ${lock.pid})` : "";
  const expires =
    lock.expiresAt instanceof Date ? lock.expiresAt.toISOString() : String(lock.expiresAt);
  return `owner ${lock.ownerId}${host}${pid}, lease until ${expires}`;
}

/**
 * Acquires the single upgrade lease. Concurrent runners wait briefly for the
 * holder to finish; an expired lease may be taken over, which the runner then
 * treats as an interrupted upgrade unless recovery was explicitly requested.
 */
export async function acquireUpgradeLock(
  db: Db,
  opts: {
    ownerId: string;
    migrationIds: string[];
    leaseMs?: number;
    waitMs?: number;
    appVersion?: string | null;
    codeRevision?: string | null;
    now?: () => Date;
    sleep?: (ms: number) => Promise<void>;
  }
): Promise<WorldUpgradeLockDocument> {
  const leaseMs = opts.leaseMs ?? DEFAULT_UPGRADE_LOCK_LEASE_MS;
  const waitMs = opts.waitMs ?? DEFAULT_UPGRADE_LOCK_WAIT_MS;
  const nowFn = opts.now ?? (() => new Date());
  const sleep = opts.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const deadline = nowFn().getTime() + Math.max(0, waitMs);

  for (;;) {
    const now = nowFn();
    const acquired = await attemptUpgradeLockAcquire(db, {
      now,
      ownerId: opts.ownerId,
      expiresAt: new Date(now.getTime() + leaseMs),
      migrationIds: opts.migrationIds,
      appVersion: opts.appVersion ?? null,
      codeRevision: opts.codeRevision ?? null,
    });
    if (acquired) return acquired;

    const existing = await readUpgradeLock(db);
    if (existing && existing.ownerId === opts.ownerId) return existing;
    if (!existing) continue;
    if (toMillis(existing.expiresAt) <= nowFn().getTime()) continue;
    if (nowFn().getTime() >= deadline) {
      throw new UpgradeLockUnavailableError(
        `Another upgrade is already applying migrations (${describeLock(existing)}). Wait for it to finish or release the expired lease.`,
        existing
      );
    }
    await sleep(150);
  }
}

export async function refreshUpgradeLock(
  db: Db,
  ownerId: string,
  leaseMs = DEFAULT_UPGRADE_LOCK_LEASE_MS,
  now = new Date()
): Promise<boolean> {
  const result = await specialDocs(db).updateOne(
    { _id: UPGRADE_LOCK_ID, ownerId },
    { $set: { expiresAt: new Date(now.getTime() + leaseMs) } }
  );
  return result.matchedCount === 1;
}

export async function releaseUpgradeLock(db: Db, ownerId: string): Promise<boolean> {
  const result = await specialDocs(db).deleteOne({ _id: UPGRADE_LOCK_ID, ownerId });
  return result.deletedCount === 1;
}

/**
 * Keep an upgrade lease alive during a lengthy migration. The runner checks the
 * lease before executing and before writing a success marker, so a runner that
 * lost its lease cannot commit a stale result after another runner took over.
 */
export function startUpgradeLeaseHeartbeat(
  db: Db,
  ownerId: string,
  leaseMs = DEFAULT_UPGRADE_LOCK_LEASE_MS
): { assertHeld: () => Promise<void>; stop: () => void } {
  let stopped = false;
  let lost = false;
  let lastError: unknown = null;
  let inFlight: Promise<void> | null = null;
  const tick = async () => {
    if (stopped || lost || inFlight) return;
    inFlight = (async () => {
      try {
        const held = await refreshUpgradeLock(db, ownerId, leaseMs);
        if (!held) lost = true;
      } catch (error) {
        lastError = error;
        lost = true;
      } finally {
        inFlight = null;
      }
    })();
    await inFlight;
  };
  const interval = setInterval(
    () => void tick().catch(() => {}),
    Math.max(1_000, Math.floor(leaseMs / 3))
  );
  interval.unref?.();
  return {
    async assertHeld() {
      if (stopped) throw new Error("World upgrade lease heartbeat has stopped");
      if (inFlight) await inFlight;
      if (lost) {
        throw new Error(
          `Lost the world upgrade lease${lastError instanceof Error ? `: ${lastError.message}` : ""}. Another runner may have taken over; refusing to commit.`
        );
      }
      const held = await refreshUpgradeLock(db, ownerId, leaseMs);
      if (!held) {
        lost = true;
        throw new Error(
          "Lost the world upgrade lease. Another runner may have taken over; refusing to commit."
        );
      }
    },
    stop() {
      stopped = true;
      clearInterval(interval);
    },
  };
}

async function readTurnDrainState(db: Db) {
  return (await getGameStateCollection(db)).findOne(
    { _id: "current" as never },
    {
      projection: {
        isProcessing: 1,
        processingKind: 1,
        processingHeartbeatAt: 1,
        processingStartedAt: 1,
        updatedAt: 1,
        processingAbandonedAt: 1,
        processingPhase: 1,
      },
    }
  );
}

/**
 * Wait for an already-running native turn to finish before a migration starts.
 * Combined with the turn system's post-lock gateway recheck, this makes an
 * in-flight turn and a migration mutually exclusive even if the turn passed
 * the pre-lock gateway check just before the upgrade lease was taken.
 */
export async function waitForActiveTurnDrain(
  db: Db,
  opts: {
    waitMs?: number;
    pollMs?: number;
    now?: () => Date;
    sleep?: (ms: number) => Promise<void>;
  } = {}
): Promise<{ waitedMs: number }> {
  const waitMs = opts.waitMs ?? DEFAULT_TURN_DRAIN_WAIT_MS;
  const pollMs = opts.pollMs ?? 250;
  const nowFn = opts.now ?? (() => new Date());
  const sleep = opts.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const startedAt = nowFn().getTime();
  const deadline = startedAt + Math.max(0, waitMs);
  for (;;) {
    const state = await readTurnDrainState(db);
    if (!state || !isTurnProcessingNow(state as never, nowFn())) {
      return { waitedMs: nowFn().getTime() - startedAt };
    }
    if (state.processingKind === "stockTaxMigration" || state.processingKind === "economyReset") {
      return { waitedMs: nowFn().getTime() - startedAt };
    }
    if (nowFn().getTime() >= deadline) {
      throw new Error(
        `An active turn is still processing (phase ${String((state as { processingPhase?: unknown }).processingPhase ?? "unknown")}). Wait for it to finish or mark maintenance before running migrations.`
      );
    }
    await sleep(pollMs);
  }
}

/** Explicit operator action for an abandoned lease. */
export async function forceReleaseUpgradeLock(
  db: Db,
  opts: { actor: string; now?: Date; requireExpired?: boolean } = { actor: "operator" }
): Promise<{ released: boolean; lock: WorldUpgradeLockDocument | null }> {
  const now = opts.now ?? new Date();
  const lock = await readUpgradeLock(db);
  if (!lock) return { released: false, lock: null };
  if (opts.requireExpired !== false && toMillis(lock.expiresAt) > now.getTime()) {
    throw new Error(
      `Upgrade lock is still active (${describeLock(lock)}). Set an explicit override if recovery requires breaking an active lease.`
    );
  }
  const result = await specialDocs(db).deleteOne({ _id: UPGRADE_LOCK_ID });
  return { released: result.deletedCount === 1, lock };
}

export async function setWorldMaintenanceMode(
  db: Db,
  input: { enabled: boolean; reason?: string | null; actor?: string | null; now?: Date }
): Promise<MaintenanceStateDocument> {
  const now = input.now ?? new Date();
  const existing = await readMaintenanceState(db);
  const doc: MaintenanceStateDocument = {
    _id: MAINTENANCE_STATE_ID,
    kind: "maintenance",
    enabled: input.enabled,
    reason: input.reason ?? existing?.reason ?? null,
    since: input.enabled
      ? existing?.enabled
        ? (existing.since ?? now)
        : now
      : (existing?.since ?? null),
    actor: input.actor ?? existing?.actor ?? null,
    updatedAt: now,
    endedAt: input.enabled ? null : now,
  };
  await specialDocs(db).replaceOne(
    { _id: MAINTENANCE_STATE_ID },
    { ...doc },
    {
      upsert: true,
    }
  );
  return doc;
}

/** Explicit operator action after a failed migration has been fixed by hand. */
export async function clearUpgradeFailure(
  db: Db,
  input: { reason: string; actor?: string | null; now?: Date }
): Promise<{ cleared: boolean; state: WorldUpgradeStateDocument | null }> {
  const now = input.now ?? new Date();
  const state = await readUpgradeState(db);
  if (!state || state.status !== "failed") return { cleared: false, state };
  const lastFailure = state.lastFailure ?? {
    migrationId: state.activeMigrationId ?? null,
    error: state.error ?? "Migration failed",
    failedAt: state.failedAt ?? null,
  };
  const cleared: WorldUpgradeStateDocument = {
    ...state,
    status: "completed",
    activeMigrationId: null,
    error: null,
    failedAt: null,
    updatedAt: now,
    completedAt: now,
    kind: "upgrade_state",
    lastFailure,
    failureClearedAt: now,
    failureClearedBy: input.actor ?? null,
    failureClearReason: input.reason,
  };
  await writeUpgradeState(db, cleared);
  return { cleared: true, state: cleared };
}

export async function readWorldUpgradeGate(
  db: Db,
  now = new Date()
): Promise<WorldUpgradeGateStatus> {
  const [state, lock, maintenance] = await Promise.all([
    readUpgradeState(db),
    readUpgradeLock(db),
    readMaintenanceState(db),
  ]);
  return evaluateWorldUpgradeGate({ state, lock, maintenance, now });
}

/**
 * Turn-processing guard. Fails closed: if the upgrade journal cannot be read,
 * the turn is refused instead of mutating a world of unknown state.
 */
export async function worldUpgradeTurnRefusal(db: Db, now = new Date()): Promise<string | null> {
  try {
    const gate = await readWorldUpgradeGate(db, now);
    return gate.blocked ? (gate.reason ?? "World upgrade gate is blocking turns.") : null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `Turns are blocked because the world upgrade status could not be verified: ${truncate(message)}`;
  }
}
