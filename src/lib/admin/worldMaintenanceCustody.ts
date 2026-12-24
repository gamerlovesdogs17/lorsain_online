import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";

/**
 * Durable world custody for destructive maintenance and in-flight mutations.
 *
 * Lease and ticket documents live in the existing `counters` collection. They
 * are coordination state, not world content: `terenaBackup` omits them from
 * snapshots and digests, and a reset wipes `counters` anyway.
 *
 * The protocol closes two races the pre-handler HTTP gate cannot:
 *  - a mutation that already passed the gate registers a ticket before doing
 *    work, and maintenance admission waits for live tickets to drain;
 *  - a mutation that starts after maintenance writes its lease is refused
 *    before it can touch game collections.
 * Stale tickets and leases expire by TTL, so a killed process cannot block
 * maintenance forever.
 */
export const MAINTENANCE_LEASE_DOC_ID = "worldMaintenanceLease";
export const MAINTENANCE_LEASE_KIND = "worldMaintenanceLease";
export const MUTATION_TICKET_KIND = "worldMutationTicket";
const TICKET_PREFIX = "mutation:";
const DEFAULT_TICKET_TTL_MS = 5 * 60 * 1000;
const DEFAULT_LEASE_TTL_MS = 2 * 60 * 1000;
const DEFAULT_DRAIN_TIMEOUT_MS = 8_000;
const DEFAULT_POLL_MS = 25;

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

export class WorldMaintenanceBusyError extends Error {
  constructor(
    readonly reason: "lease-active" | "drain-timeout" | "reset-admitted" | "lease-claim-lost",
    readonly activeKind?: string
  ) {
    super(
      reason === "drain-timeout"
        ? "World writes in flight did not finish before maintenance admission."
        : reason === "reset-admitted"
          ? "The world is reserved for backup, reset or restoration. Try again when maintenance ends."
          : "Another backup, reset or restoration operation holds world custody."
    );
    this.name = "WorldMaintenanceBusyError";
  }
}

type CounterDocument = { _id: string } & Record<string, unknown>;

function countersCollection(db: Db) {
  return db.collection<CounterDocument>("counters");
}

function expiry(value: unknown): number {
  return value instanceof Date ? value.getTime() : new Date(value as string).getTime();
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

function toLease(doc: Record<string, unknown> | null, now: Date): WorldMaintenanceLease | null {
  if (!doc || doc.kind !== MAINTENANCE_LEASE_KIND) return null;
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

/** Current live maintenance lease, or null when none is held or the lease expired. */
export async function readActiveWorldMaintenanceLease(
  db: Db,
  now: Date = new Date()
): Promise<WorldMaintenanceLease | null> {
  const doc = await countersCollection(db).findOne({ _id: MAINTENANCE_LEASE_DOC_ID });
  return toLease(doc, now);
}

export interface WorldMutationTicket {
  readonly id: string;
  readonly expiresAt: Date;
}

/**
 * Register an in-flight mutation before it changes world data. Maintenance
 * admission blocks while a live ticket exists; a new mutation is refused while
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
  const counters = countersCollection(db);
  await counters.insertOne(ticket as unknown as CounterDocument);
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
  await countersCollection(db)
    .deleteOne({ _id: ticket.id, kind: MUTATION_TICKET_KIND })
    .catch(() => {});
}

/** Run a world mutation inside a durable admission ticket. */
export async function withWorldMutationCustody<T>(
  db: Db,
  work: () => Promise<T>,
  options: { owner?: string; ttlMs?: number } = {}
): Promise<T> {
  const ticket = await beginWorldMutation(db, options);
  try {
    return await work();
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

/** Count live mutation tickets; expired tickets are ignored and left to be overwritten. */
async function liveMutationTickets(db: Db, now: Date): Promise<number> {
  const rows = await countersCollection(db).find({ kind: MUTATION_TICKET_KIND }).toArray();
  return rows.filter((row) => expiry(row.expiresAt) > now.getTime()).length;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** One compare-and-set attempt to claim the single maintenance lease. */
async function attemptMaintenanceLeaseClaim(
  counters: ReturnType<typeof countersCollection>,
  lease: LeaseDocument,
  now: Date
): Promise<boolean> {
  const existing = await counters.findOne({ _id: MAINTENANCE_LEASE_DOC_ID });
  const active = toLease(existing, now);
  if (active) throw new WorldMaintenanceBusyError("lease-active", active.kind);
  if (!existing) {
    try {
      await counters.insertOne(lease as unknown as CounterDocument);
      return true;
    } catch (error) {
      if (!(error instanceof Error) || !/duplicate|E11000/i.test(error.message)) throw error;
      return false;
    }
  }
  const replaced = await counters.updateOne(
    { _id: MAINTENANCE_LEASE_DOC_ID, leaseId: existing.leaseId },
    { $set: lease as unknown as CounterDocument }
  );
  return replaced.matchedCount === 1;
}

/**
 * Take exclusive custody and wait for mutations admitted earlier to finish.
 * Fails closed on an active lease or when tickets do not drain in time, and
 * releases its own lease before throwing so a failed admission leaves no
 * stale lock behind.
 */
export async function acquireWorldMaintenanceLease(
  db: Db,
  options: AcquireWorldMaintenanceOptions
): Promise<WorldMaintenanceLease> {
  const now = options.now ?? new Date();
  const leaseTtlMs = options.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS;
  const drainTimeoutMs = options.drainTimeoutMs ?? DEFAULT_DRAIN_TIMEOUT_MS;
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS;
  const counters = countersCollection(db);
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
    await releaseWorldMaintenanceLease(db, lease.leaseId).catch(() => {});
    throw error;
  }
}

export async function releaseWorldMaintenanceLease(db: Db, leaseId: string): Promise<boolean> {
  const result = await countersCollection(db).deleteOne({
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
    return await work(lease);
  } finally {
    await releaseWorldMaintenanceLease(db, lease.leaseId);
  }
}
