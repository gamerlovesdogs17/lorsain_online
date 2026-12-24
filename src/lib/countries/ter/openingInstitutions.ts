import type { Db } from "mongodb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { statesCollection } from "@/lib/db/repositories/states";
import { ensureTerenaConstitutionalCourt } from "./judicial";
import {
  processTerenaAssemblyLeadershipLifecycle,
  type TerenaLeadershipLifecycleResult,
} from "./legislature/leadership/host";
import { syncTerenaCommittees } from "./legislature/committees/host";

export interface TerenaOpeningInstitutionsResult {
  applied: boolean;
  courtInserted: number;
  courtSeated: number;
  leadership: TerenaLeadershipLifecycleResult | null;
  committees: number;
  currentTurn: number | null;
}

const SKIPPED: TerenaOpeningInstitutionsResult = {
  applied: false,
  courtInserted: 0,
  courtSeated: 0,
  leadership: null,
  committees: 0,
  currentTurn: null,
};

/**
 * Establish the court and the opening Assembly leadership state. Existing
 * rows are preserved. Can run inside the opening transaction or as an
 * idempotent repair.
 */
export async function initializeTerenaOpeningInstitutions(
  db: Db,
  options: { now?: Date; currentTurn?: number } = {}
): Promise<TerenaOpeningInstitutionsResult> {
  const now = options.now ?? new Date();
  if (!Number.isFinite(now.getTime())) throw new Error("Opening institution time must be valid");
  const [state, terenaState] = await Promise.all([
    gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { preset: 1, currentTurn: 1 } }
    ),
    statesCollection(db).findOne({ countryId: "TER" }, { projection: { _id: 1 } }),
  ]);
  if (state?.preset !== "2028-default" || !terenaState) return SKIPPED;
  const recordedTurn =
    typeof state.currentTurn === "number" && Number.isSafeInteger(state.currentTurn)
      ? state.currentTurn
      : 0;
  const requestedTurn =
    typeof options.currentTurn === "number" && Number.isSafeInteger(options.currentTurn)
      ? options.currentTurn
      : null;
  const currentTurn = Math.max(1, requestedTurn ?? recordedTurn);
  const court = await ensureTerenaConstitutionalCourt(db, now);
  const leadership = await processTerenaAssemblyLeadershipLifecycle(db, { now, currentTurn });
  const committees = await syncTerenaCommittees(db, { now, currentTurn });
  return {
    applied: true,
    courtInserted: court.inserted,
    courtSeated: court.seated,
    leadership,
    committees: committees.committees,
    currentTurn,
  };
}
