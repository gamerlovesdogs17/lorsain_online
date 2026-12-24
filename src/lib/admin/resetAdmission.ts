import { randomUUID } from "node:crypto";
import type { Db, Filter } from "mongodb";
import type { GameState } from "@/lib/db/types/gameState";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import {
  acquireWorldMaintenanceLease,
  releaseWorldMaintenanceLease,
  type WorldMaintenanceKind,
} from "./worldMaintenanceCustody";

export interface WorldResetReservation {
  readonly id: string;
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
  /** How long admission waits for mutation tickets admitted before the claim. */
  drainTimeoutMs?: number;
  /** Lifetime of the maintenance lease, renewed only by a new admission. */
  leaseTtlMs?: number;
}

/** Reserve an idle world before teardown; turn acquisition checks the same document. */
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
    return work(reservation);
  }
  const current = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { _id: 1 } }
  );
  if (!current) return work();
  const id = randomUUID();
  const touchState = options.touchState !== false;
  let leaseId: string | null = null;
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
    // The resetAdmissionId claim rejects new mutation tickets; the lease plus
    // drain wait for tickets admitted before the claim to finish. A failed
    // admission release also clears the claim in the finally below.
    const lease = await acquireWorldMaintenanceLease(db, {
      kind: options.custodyKind ?? (touchState ? "reset" : "backup"),
      owner: id,
      ...(options.leaseTtlMs != null ? { leaseTtlMs: options.leaseTtlMs } : {}),
      ...(options.drainTimeoutMs != null ? { drainTimeoutMs: options.drainTimeoutMs } : {}),
    });
    leaseId = lease.leaseId;
    return await work({ id });
  } finally {
    if (leaseId) await releaseWorldMaintenanceLease(db, leaseId).catch(() => {});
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
