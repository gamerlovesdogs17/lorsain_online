import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { Collection, Db } from "mongodb";
import { countersCollection } from "@/lib/db/repositories/counters";
import { gameStateCollection } from "@/lib/db/repositories/gameState";

/**
 * Durable world custody for destructive maintenance and in-flight mutations.
 *
 * Coordination state lives in `counters` and is omitted from backup snapshots
 * and digests. A mutation registers before work; maintenance waits for live
 * registrations to drain. A mutation that starts after a maintenance lease is
 * written is refused. Stale registrations and leases expire by TTL.
 */
export const MAINTENANCE_LEASE_DOC_ID = "worldMaintenanceLease";
export const MAINTENANCE_LEASE_KIND = "worldMaintenanceLease";
export const MUTATION_TICKET_KIND = "worldMutationTicket";
const TICKET_PREFIX = "mutation:";
const DEFAULT_TICKET_TTL_MS = 5 * 60 * 1000;
export const DEFAULT_LEASE_TTL_MS = 2 * 60 * 1000;
const DEFAULT_DRAIN_TIMEOUT_MS = 8_000;
const DEFAULT_POLL_MS = 25;
const LEASE_RENEW_INTERVAL_MIN_MS = 25;

export type WorldMaintenanceKind = "backup" | "reset" | "restore";

export interface WorldMaintenanceLease {
  readonly leaseId: string;
  readonly kind: WorldMaintenanceKind;
  readonly owner: string;
  readonly acquiredAt: Date;
  readonly expiresAt: Date;
}

interface LeaseDocument {
  _id: string;
  kind: typeof MAINTENANCE_LEASE_KIND;
  leaseId: string;
  custodyKind: WorldMaintenanceKind;
  owner: string;
  acquiredAt: Date;
  expiresAt: Date;
}

interface MutationTicketDocument {
  _id: string;
  kind: typeof MUTATION_TICKET_KIND;
  owner: string;
  startedAt: Date;
  expiresAt: Date;
}

export type WorldMaintenanceBusyReason =
  "lease-active" | "drain-timeout" | "reset-admitted" | "lease-claim-lost" | "lease-lost";

export class WorldMaintenanceBusyError extends Error {
  constructor(
    readonly reason: WorldMaintenanceBusyReason,
    readonly activeKind?: string
  ) {
    super(
      reason === "drain-timeout"
        ? "World writes in flight did not finish before maintenance admission."
        : reason === "reset-admitted"
          ? "The world is reserved for backup, reset or restoration. Try again when maintenance ends."
          : reason === "lease-lost"
            ? "World maintenance custody was lost to another operation."
            : "Another backup, reset or restoration operation holds world custody."
    );
    this.name = "WorldMaintenanceBusyError";
  }
}

type CounterDocument = { _id: string } & Record<string, unknown>;

interface LeaseKeeperState {
  leaseTtlMs: number;
  timer: NodeJS.Timeout | null;
  lost: WorldMaintenanceBusyError | null;
  closing: boolean;
  renewing: boolean;
}

const keepers = new WeakMap<Db, Map<string, LeaseKeeperState>>();

function keeperMap(db: Db): Map<string, LeaseKeeperState> {
  let map = keepers.get(db);
  if (!map) {
    map = new Map();
    keepers.set(db, map);
  }
  return map;
}

function expiry(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  if (typeof value === "string") return new Date(value).getTime();
  return Number.NaN;
}

/** True for coordination documents that must not enter backup snapshots or digests. */
export function isWorldCustodyDocument(collection: string, doc: Record<string, unknown>): boolean {
  if (collection !== "counters") return false;
  if (doc._id === MAINTENANCE_LEASE_DOC_ID) return true;
  return (
    typeof doc._id === "string" &&
    doc._id.startsWith(TICKET_PREFIX) &&
    doc.kind === MUTATION_TICKET_KIND
  );
}

function toLease(input: unknown, now: Date): WorldMaintenanceLease | null {
  if (!input || typeof input !== "object") return null;
  const doc = input as Record<string, unknown>;
  if (doc.kind !== MAINTENANCE_LEASE_KIND) return null;
  if (typeof doc.leaseId !== "string" || typeof doc.owner !== "string") return null;
  if (expiry(doc.expiresAt) <= now.getTime()) return null;
  const kind = doc.custodyKind;
  if (kind !== "backup" && kind !== "reset" && kind !== "restore") return null;
  return {
    leaseId: doc.leaseId,
    kind,
    owner: doc.owner,
    acquiredAt: new Date(doc.acquiredAt as Date),
    expiresAt: new Date(doc.expiresAt as Date),
  };
}

/** Parse a lease document read as part of an admission projection. */
export function activeMaintenanceLeaseFromDocument(
  input: unknown,
  now: Date = new Date()
): WorldMaintenanceLease | null {
  return toLease(input, now);
}

/** Current live maintenance lease, or null when none is held or the lease expired. */
export async function readActiveWorldMaintenanceLease(
  db: Db,
  now: Date = new Date()
): Promise<WorldMaintenanceLease | null> {
  const doc = await countersCollection<CounterDocument>(db).findOne({
    _id: MAINTENANCE_LEASE_DOC_ID,
  });
  return toLease(doc, now);
}

export interface WorldMutationTicket {
  readonly id: string;
  readonly expiresAt: Date;
}

/**
 * Register an in-flight mutation before it changes world data. Maintenance
 * admission waits for live registrations; a new mutation is refused while
 * maintenance custody or a reset admission is held.
 */
export async function beginWorldMutation(
  db: Db,
  options: { owner?: string; ttlMs?: number } = {}
): Promise<WorldMutationTicket> {
  const now = new Date();
  const ttlMs = options.ttlMs ?? DEFAULT_TICKET_TTL_MS;
  const id = `${TICKET_PREFIX}${randomUUID()}`;
  const ticket: MutationTicketDocument = {
    _id: id,
    kind: MUTATION_TICKET_KIND,
    owner: options.owner ?? "world-mutation",
    startedAt: now,
    expiresAt: new Date(now.getTime() + ttlMs),
  };
  const counters = countersCollection<MutationTicketDocument>(db);
  await counters.insertOne(ticket);
  try {
    const lease = await readActiveWorldMaintenanceLease(db, now);
    if (lease) throw new WorldMaintenanceBusyError("lease-active", lease.kind);
    const state = await gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { resetAdmissionId: 1 } }
    );
    const admitted = (state as { resetAdmissionId?: unknown } | null)?.resetAdmissionId;
    if (typeof admitted === "string" && admitted.trim().length > 0)
      throw new WorldMaintenanceBusyError("reset-admitted");
    return { id, expiresAt: ticket.expiresAt };
  } catch (error) {
    await counters.deleteOne({ _id: id }).catch(() => {});
    throw error;
  }
}

export async function endWorldMutation(db: Db, ticket: WorldMutationTicket): Promise<void> {
  await countersCollection<CounterDocument>(db)
    .deleteOne({ _id: ticket.id, kind: MUTATION_TICKET_KIND })
    .catch(() => {});
}

/** Nested route and command wrappers in one request share one admission registration. */
const mutationScopes = new AsyncLocalStorage<Map<string, ScopedMutationTicket>>();

interface ScopedMutationTicket {
  db: Db;
  ticket: WorldMutationTicket;
}

interface PendingMutationAdmission {
  options: { owner?: string; ttlMs?: number };
  acquired: Map<string, ScopedMutationTicket>;
  pending: Map<string, Promise<void>>;
  refusal: WorldMaintenanceBusyError | null;
}

const pendingAdmissions = new AsyncLocalStorage<PendingMutationAdmission>();

/**
 * Admit the first database handle a mutating route touches. Route validation
 * and auth refusals that never reach the database stay off the custody path.
 */
export async function admitWorldMutation(db: Db): Promise<void> {
  const admission = pendingAdmissions.getStore();
  if (!admission) return;
  if (admission.refusal) throw admission.refusal;
  const key = db.databaseName;
  if (admission.acquired.has(key) || mutationScopes.getStore()?.has(key)) return;
  const inFlight = admission.pending.get(key);
  if (inFlight) return inFlight;
  const acquire = (async () => {
    try {
      const ticket = await beginWorldMutation(db, admission.options);
      admission.acquired.set(key, { db, ticket });
    } catch (error) {
      if (error instanceof WorldMaintenanceBusyError) admission.refusal = error;
      throw error;
    }
  })();
  admission.pending.set(key, acquire);
  try {
    await acquire;
  } finally {
    admission.pending.delete(key);
  }
}

export type AdmittedMutationOutcome<T> =
  { ok: true; value: T } | { ok: false; error: unknown; refusal: WorldMaintenanceBusyError | null };

/** Run one route request inside a lazy admission scope and release its tickets. */
export async function runAdmittedWorldMutation<T>(
  work: () => Promise<T>,
  options: { owner?: string; ttlMs?: number } = {}
): Promise<AdmittedMutationOutcome<T>> {
  const admission: PendingMutationAdmission = {
    options,
    acquired: new Map(),
    pending: new Map(),
    refusal: null,
  };
  let value: T | undefined;
  let failure: unknown;
  let failed = false;
  try {
    value = await pendingAdmissions.run(admission, work);
  } catch (error) {
    failed = true;
    failure = error;
  }
  for (const { db, ticket } of admission.acquired.values()) await endWorldMutation(db, ticket);
  admission.acquired.clear();
  if (admission.refusal) return { ok: false, error: admission.refusal, refusal: admission.refusal };
  if (failed)
    return {
      ok: false,
      error: failure,
      refusal: failure instanceof WorldMaintenanceBusyError ? failure : null,
    };
  return { ok: true, value: value as T };
}

/** Run a world mutation inside a durable admission registration. */
export async function withWorldMutationCustody<T>(
  db: Db,
  work: () => Promise<T>,
  options: { owner?: string; ttlMs?: number } = {}
): Promise<T> {
  const admission = pendingAdmissions.getStore();
  if (admission) {
    await admitWorldMutation(db);
    return work();
  }
  const key = db.databaseName;
  if (mutationScopes.getStore()?.has(key)) return work();
  const ticket = await beginWorldMutation(db, options);
  const scope = new Map(mutationScopes.getStore() ?? []);
  scope.set(key, { db, ticket });
  try {
    return await mutationScopes.run(scope, work);
  } finally {
    await endWorldMutation(db, ticket);
  }
}

export interface AcquireWorldMaintenanceOptions {
  kind: WorldMaintenanceKind;
  owner: string;
  leaseTtlMs?: number;
  drainTimeoutMs?: number;
  pollMs?: number;
  now?: Date;
}

/** Count live mutation registrations; expired ones are ignored. */
async function liveMutationTickets(db: Db, now: Date): Promise<number> {
  const rows = await countersCollection<CounterDocument>(db)
    .find({ kind: MUTATION_TICKET_KIND })
    .toArray();
  return rows.filter((row) => expiry(row.expiresAt) > now.getTime()).length;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stopKeeper(db: Db, leaseId: string): void {
  const map = keepers.get(db);
  const state = map?.get(leaseId);
  if (!state) return;
  state.closing = true;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  map?.delete(leaseId);
}

/**
 * Renew our lease by compare-and-set on leaseId. Returns false when another
 * holder acquired custody or the lease already expired.
 */
export async function renewWorldMaintenanceLease(
  db: Db,
  leaseId: string,
  leaseTtlMs: number = DEFAULT_LEASE_TTL_MS,
  now: Date = new Date()
): Promise<boolean> {
  const result = await countersCollection<CounterDocument>(db).updateOne(
    {
      _id: MAINTENANCE_LEASE_DOC_ID,
      kind: MAINTENANCE_LEASE_KIND,
      leaseId,
      expiresAt: { $gt: now },
    },
    { $set: { expiresAt: new Date(now.getTime() + leaseTtlMs) } }
  );
  return result.matchedCount === 1;
}

/** Authoritative fencing check before a destructive step or commit. */
export async function assertWorldMaintenanceLeaseHeld(
  db: Db,
  leaseId: string,
  now: Date = new Date()
): Promise<void> {
  const keeper = keepers.get(db)?.get(leaseId);
  if (keeper?.lost) {
    stopKeeper(db, leaseId);
    throw new WorldMaintenanceBusyError("lease-lost");
  }
  const doc = await countersCollection<CounterDocument>(db).findOne(
    { _id: MAINTENANCE_LEASE_DOC_ID },
    { projection: { kind: 1, leaseId: 1, expiresAt: 1 } }
  );
  if (
    !doc ||
    doc.kind !== MAINTENANCE_LEASE_KIND ||
    doc.leaseId !== leaseId ||
    expiry(doc.expiresAt) <= now.getTime()
  ) {
    stopKeeper(db, leaseId);
    throw new WorldMaintenanceBusyError("lease-lost");
  }
}

function startLeaseKeeper(db: Db, lease: LeaseDocument, leaseTtlMs: number): void {
  const intervalMs = Math.max(LEASE_RENEW_INTERVAL_MIN_MS, Math.floor(leaseTtlMs / 3));
  const state: LeaseKeeperState = {
    leaseTtlMs,
    timer: null,
    lost: null,
    closing: false,
    renewing: false,
  };
  const tick = async () => {
    if (state.closing || state.lost || state.renewing) return;
    state.renewing = true;
    try {
      const renewed = await renewWorldMaintenanceLease(db, lease.leaseId, state.leaseTtlMs);
      if (!renewed) {
        state.lost = new WorldMaintenanceBusyError("lease-lost");
        if (state.timer) clearInterval(state.timer);
        state.timer = null;
      }
    } catch {
      // The next tick retries; fencing checks read the lease authoritatively.
    } finally {
      state.renewing = false;
    }
  };
  state.timer = setInterval(() => void tick(), intervalMs);
  state.timer.unref?.();
  keeperMap(db).set(lease.leaseId, state);
}

/** One compare-and-set attempt to claim the single maintenance lease. */
async function attemptMaintenanceLeaseClaim(
  counters: Collection<LeaseDocument>,
  lease: LeaseDocument,
  now: Date
): Promise<boolean> {
  const existing = await counters.findOne({ _id: MAINTENANCE_LEASE_DOC_ID });
  const active = toLease(existing, now);
  if (active) throw new WorldMaintenanceBusyError("lease-active", active.kind);
  if (!existing) {
    try {
      await counters.insertOne(lease);
      return true;
    } catch (error) {
      if (!(error instanceof Error) || !/duplicate|E11000/i.test(error.message)) throw error;
      return false;
    }
  }
  const replaced = await counters.updateOne(
    { _id: MAINTENANCE_LEASE_DOC_ID, leaseId: existing.leaseId },
    { $set: lease }
  );
  return replaced.matchedCount === 1;
}

/**
 * Take exclusive custody and wait for mutations admitted earlier to finish.
 * Renewal keeps live custody across long operations; a lost lease fails closed.
 */
export async function acquireWorldMaintenanceLease(
  db: Db,
  options: AcquireWorldMaintenanceOptions
): Promise<WorldMaintenanceLease> {
  const now = options.now ?? new Date();
  const leaseTtlMs = Math.max(1, options.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS);
  const drainTimeoutMs = options.drainTimeoutMs ?? DEFAULT_DRAIN_TIMEOUT_MS;
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS;
  const counters = countersCollection<LeaseDocument>(db);
  const lease: LeaseDocument = {
    _id: MAINTENANCE_LEASE_DOC_ID,
    kind: MAINTENANCE_LEASE_KIND,
    leaseId: randomUUID(),
    custodyKind: options.kind,
    owner: options.owner,
    acquiredAt: now,
    expiresAt: new Date(now.getTime() + leaseTtlMs),
  };

  let claimed = false;
  for (let attempt = 0; attempt < 5 && !claimed; attempt++) {
    claimed = await attemptMaintenanceLeaseClaim(counters, lease, now);
  }
  if (!claimed) throw new WorldMaintenanceBusyError("lease-claim-lost");
  startLeaseKeeper(db, lease, leaseTtlMs);

  const deadline = Date.now() + drainTimeoutMs;
  try {
    for (;;) {
      if ((await liveMutationTickets(db, new Date())) === 0) {
        return {
          leaseId: lease.leaseId,
          kind: lease.custodyKind,
          owner: lease.owner,
          acquiredAt: lease.acquiredAt,
          expiresAt: lease.expiresAt,
        };
      }
      if (Date.now() >= deadline) throw new WorldMaintenanceBusyError("drain-timeout");
      await sleep(pollMs);
    }
  } catch (error) {
    stopKeeper(db, lease.leaseId);
    await releaseWorldMaintenanceLease(db, lease.leaseId).catch(() => {});
    throw error;
  }
}

export async function releaseWorldMaintenanceLease(db: Db, leaseId: string): Promise<boolean> {
  stopKeeper(db, leaseId);
  const result = await countersCollection<CounterDocument>(db).deleteOne({
    _id: MAINTENANCE_LEASE_DOC_ID,
    leaseId,
  });
  return result.deletedCount === 1;
}

export async function withWorldMaintenanceLease<T>(
  db: Db,
  options: AcquireWorldMaintenanceOptions,
  work: (lease: WorldMaintenanceLease) => Promise<T>
): Promise<T> {
  const lease = await acquireWorldMaintenanceLease(db, options);
  try {
    await assertWorldMaintenanceLeaseHeld(db, lease.leaseId);
    return await work(lease);
  } finally {
    await releaseWorldMaintenanceLease(db, lease.leaseId);
  }
}
