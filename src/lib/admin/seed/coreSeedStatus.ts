import type { Db, Document } from "mongodb";
import { statesCollection } from "@/lib/db/repositories/states";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { stateBudgetsCollection } from "@/lib/db/repositories/stateBudgets";
import { formulaGrantsCollection } from "@/lib/db/repositories/formulaGrants";

export interface CoreSeedStatus {
  stateCount: number;
  nationalBudgetCount: number;
  stateBudgetCount: number;
  formulaGrantCount: number;
  budgetsSeeded: boolean;
  complete: boolean;
}

/** Read-only check shared by startup and `runSeed`'s already-seeded fast path. */
export async function readCoreSeedStatus(db: Db): Promise<CoreSeedStatus> {
  const [stateCount, nationalBudgetCount, stateBudgetCount, formulaGrantCount] = await Promise.all([
    statesCollection<Document>(db).countDocuments(),
    federalBudgetCollection<Document>(db).countDocuments(),
    stateBudgetsCollection<Document>(db).countDocuments(),
    formulaGrantsCollection<Document>(db).countDocuments(),
  ]);
  const budgetsSeeded = nationalBudgetCount > 0 && stateBudgetCount > 0 && formulaGrantCount > 0;
  return {
    stateCount,
    nationalBudgetCount,
    stateBudgetCount,
    formulaGrantCount,
    budgetsSeeded,
    complete: stateCount > 0 && budgetsSeeded,
  };
}
