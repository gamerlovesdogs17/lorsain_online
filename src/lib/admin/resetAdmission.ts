import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { Db, Filter } from "mongodb";
import type { GameState } from "@/lib/db/types/gameState";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import {
  acquireWorldMaintenanceLease,
  assertWorldMaintenanceLeaseHeld,
  releaseWorldMaintenanceLease,
  type WorldMaintenanceKind,
} from "./worldMaintenanceCustody";

export interface WorldResetReservation {
  readonly id: string;
  /** Fencing check for destructive steps; absent outside a custody lease. */
  assertCustody?: () => Promise<void>;
}

export interface WorldResetAdmissionOptions {
  /**
   * When false, the claim only sets resetAdmissionId and leaves isActive and
   * updatedAt untouched. Snapshot comparisons then see the same world state
   * before, during and after the claim.
   */
  touchState?: boolean;
  /** Custody kind recorded on the exclusive maintenance lease. */
  custodyKind?: WorldMaintenanceKind;
  /** How long admission waits for mutation registrations admitted before the claim. */
  drainTimeoutMs?: number;
  /** Lifetime of each maintenance lease renewal. */
  leaseTtlMs?: number;
}

interface AdmissionContext {
  db: Db;
  leaseId: string;
}

const admissionContext = new AsyncLocalStorage<AdmissionContext>();

/** Reserve an idle world before teardown; nested seed admissions share the outer lease. */
export async function withWorldResetAdmission<T>(
  db: Db,
  work: (reservation?: WorldResetReservation) => Promise<T>,
  reservation?: WorldResetReservation,
  admissionGuard?: Filter<GameState>,
  options: WorldResetAdmissionOptions = {}
): Promise<T> {
  if (reservation) {
    const owned = await gameStateCollection(db).findOne(
      { _id: "current", resetAdmissionId: reservation.id, isProcessing: { $ne: true } },
      { projection: { _id: 1 } }
    );
    if (!owned) throw new Error("World reset admission was lost before teardown");
    await reservation.assertCustody?.();
    return work(reservation);
  }
  const current = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { _id: 1 } }
  );
  if (!current) return work();
  const id = randomUUID();
  const touchState = options.touchState !== false;
  const inherited = admissionContext.getStore();
  const sharedLeaseId =
    inherited &&
    (inherited.db === db ||
      (typeof db.databaseName === "string" && inherited.db.databaseName === db.databaseName))
      ? inherited.leaseId
      : null;
  let ownedLeaseId: string | null = null;
  try {
    const claim = await gameStateCollection(db).updateOne(
      {
        _id: "current",
        isProcessing: { $ne: true },
        resetAdmissionId: null,
        processingKind: { $nin: ["economyReset", "stockTaxMigration"] },
        ...(admissionGuard ? { $and: [admissionGuard] } : {}),
      },
      {
        $set: touchState
          ? { isActive: false, resetAdmissionId: id, updatedAt: new Date() }
          : { resetAdmissionId: id },
      }
    );
    if (claim.matchedCount !== 1)
      throw new Error(
        "A turn, migration or reset is processing. Finish its recovery before resetting the world."
      );
    // The resetAdmissionId claim rejects new mutation registrations; the lease
    // and drain wait let registrations admitted before the claim finish.
    let leaseId = sharedLeaseId;
    if (!leaseId) {
      const lease = await acquireWorldMaintenanceLease(db, {
        kind: options.custodyKind ?? (touchState ? "reset" : "backup"),
        owner: id,
        ...(options.leaseTtlMs != null ? { leaseTtlMs: options.leaseTtlMs } : {}),
        ...(options.drainTimeoutMs != null ? { drainTimeoutMs: options.drainTimeoutMs } : {}),
      });
      ownedLeaseId = lease.leaseId;
      leaseId = lease.leaseId;
    }
    const activeLeaseId = leaseId;
    await assertWorldMaintenanceLeaseHeld(db, activeLeaseId);
    const guard = { id, assertCustody: () => assertWorldMaintenanceLeaseHeld(db, activeLeaseId) };
    return await admissionContext.run({ db, leaseId: activeLeaseId }, () => work(guard));
  } finally {
    if (ownedLeaseId) await releaseWorldMaintenanceLease(db, ownedLeaseId).catch(() => {});
    await gameStateCollection(db).updateOne(
      { _id: "current", resetAdmissionId: id },
      {
        $set: touchState
          ? { resetAdmissionId: null, updatedAt: new Date() }
          : { resetAdmissionId: null },
      }
    );
  }
}
