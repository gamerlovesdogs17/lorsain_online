import { randomUUID } from "node:crypto";
import type { Db, Filter } from "mongodb";
import type { GameState } from "@/lib/db/types/gameState";
import { gameStateCollection } from "@/lib/db/repositories/gameState";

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
    return await work({ id });
  } finally {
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
