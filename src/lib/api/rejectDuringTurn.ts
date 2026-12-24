import { NextResponse } from "next/server";
import type { Db } from "mongodb";
import { isTurnProcessingNow } from "@/lib/turn/processingLock";
import { errorResponse } from "@/lib/api/errors";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { worldUpgradeTurnRefusal } from "@/lib/migrations/upgradeGate";

/**
 * Reject a player mutation while a live turn lock is processing snapshots of
 * the same economy or a migration holds the persistent-world upgrade gate.
 * Stale locks do not block play.
 */
export async function rejectDuringTurn(db: Db): Promise<NextResponse | null> {
  const upgradeRefusal = await worldUpgradeTurnRefusal(db);
  if (upgradeRefusal)
    return errorResponse(409, upgradeRefusal, { code: "world_upgrade_in_progress" });
  const gameState = await gameStateCollection(db).findOne(
    { _id: "current" },
    {
      projection: {
        isProcessing: 1,
        processingKind: 1,
        processingHeartbeatAt: 1,
        processingStartedAt: 1,
        resetAdmissionId: 1,
        updatedAt: 1,
      },
    }
  );

  if (typeof gameState?.resetAdmissionId === "string" && gameState.resetAdmissionId.trim()) {
    return errorResponse(
      409,
      "The world is reserved for backup, reset or restoration. Try again when maintenance ends.",
      { code: "world_reset_in_progress" }
    );
  }
  if (gameState?.processingKind === "stockTaxMigration")
    return errorResponse(409, "Stock holding maintenance is in progress, try again shortly.", {
      code: "maintenance_in_progress",
    });
  if (gameState?.processingKind === "economyReset")
    return errorResponse(409, "Economy maintenance is in progress, try again shortly.", {
      code: "maintenance_in_progress",
    });
  if (!gameState || !isTurnProcessingNow(gameState)) return null;

  return errorResponse(409, "The game is processing this turn, try again shortly.", {
    code: "turn_processing",
  });
}
