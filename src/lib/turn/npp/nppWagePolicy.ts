/**
 * NPP wage policy for labour wages+ worlds.
 *
 * Quality, unionization and labour cost all hang off wageLevel. Player CEOs
 * set it; NPP CEOs use this pass instead. Shortages, vacancies and healthy
 * margins pay up for labour and quality; sustained losses, cash stress or
 * persistent gluts cut toward the floor. Steps are bounded per turn so a shock
 * does not rewrite the wage bill in one tick. Union floors apply at cost time
 * (collectiveAgreementEffects) and are not written here.
 */
import type { ObjectId } from "mongodb";
import type { Corporation } from "@/lib/db/types";
import { clampWageLevel } from "@/lib/labour/laborCost";
import { sectorShortageScore, type CommodityPriceRatioFn } from "@/lib/turn/npp/marketSignals";
import { CHRONIC_LOW_FILL_THRESHOLD } from "@/lib/turn/npp/strategyExpectedRevenue";
import type { SectorProfitInfo } from "@/lib/turn/npp/sectorProfitability";
import type { NppSectorUpdateDoc } from "@/lib/turn/npp/corpDecisionTypes";
import { nppSoldShare, type SoldShareWorld } from "@/lib/turn/npp/rules/fundedSellThrough";
import { decideNppWageTarget } from "@/lib/turn/npp/rules/nppOperatingPolicy";
import { NPP_WAGE_BASELINE, NPP_WAGE_STEP } from "@/lib/turn/npp/nppCorporationTuning";

export type NppWageSectorUpdate = {
  filter: { _id: ObjectId };
  update: NppSectorUpdateDoc;
};

/** Append at most one wage-level write per eligible sector and return how many were written. */
export function pushNppWageUpdates(args: {
  corp: Pick<Corporation, "countryId">;
  sectorProfits: SectorProfitInfo[];
  divestedSectorIds: ObjectId[];
  priceRatioOf: CommodityPriceRatioFn;
  now: Date;
  sectorUpdates: NppWageSectorUpdate[];
  /** Which sold share the glut test reads (rules/fundedSellThrough nppSoldShare). */
  soldShareWorld: SoldShareWorld;
  /** Operating cash is at or below the NPP cash reserve floor. */
  cashCrisis?: boolean;
  /** Per-turn debt service meets or exceeds gross realized operating income. */
  debtDominant?: boolean;
  /** Production target chosen earlier in this decision, by sector id. */
  plannedProductionPolicyBySectorId?: ReadonlyMap<string, number>;
}): number {
  const {
    corp,
    sectorProfits,
    divestedSectorIds,
    priceRatioOf,
    now,
    sectorUpdates,
    soldShareWorld,
    plannedProductionPolicyBySectorId,
  } = args;
  let adjustments = 0;
  for (const sp of sectorProfits) {
    if (divestedSectorIds.includes(sp.sector._id)) continue;
    if (sp.sector.mothballed === true) continue;
    const sector = sp.sector;
    const soldShare = nppSoldShare(sector, soldShareWorld);
    const chronicLowFill = soldShare != null && soldShare < CHRONIC_LOW_FILL_THRESHOLD;
    const shortage = sectorShortageScore(
      sector.sectorType,
      sector.countryId ?? corp.countryId,
      priceRatioOf
    );
    const workersDesired = sector.workersDesired;
    const workers = sector.workers;
    const staffingFactor =
      typeof sector.labourStaffingFactor === "number" &&
      Number.isFinite(sector.labourStaffingFactor)
        ? sector.labourStaffingFactor
        : typeof workersDesired === "number" &&
            workersDesired > 0 &&
            typeof workers === "number" &&
            Number.isFinite(workers)
          ? workers / workersDesired
          : null;
    const decision = decideNppWageTarget({
      currentLevel: sector.wageLevel ?? NPP_WAGE_BASELINE,
      marginCategory: sp.marginCategory,
      shortageScore: shortage,
      soldShare,
      chronicLowFill,
      labourStaffingFactor: staffingFactor,
      workers: typeof workers === "number" && Number.isFinite(workers) ? workers : null,
      workersDesired:
        typeof workersDesired === "number" && Number.isFinite(workersDesired)
          ? workersDesired
          : null,
      productionPolicy:
        plannedProductionPolicyBySectorId?.get(sector._id.toString()) ??
        sector.productionPolicy ??
        0,
      lossTurns: sector.pnlLossTurns ?? 0,
      cashCrisis: args.cashCrisis === true,
      debtDominant: args.debtDominant === true,
    });
    const current = sector.wageLevel ?? NPP_WAGE_BASELINE;
    const delta = Math.max(-NPP_WAGE_STEP, Math.min(NPP_WAGE_STEP, decision.target - current));
    const next = clampWageLevel(Math.round((current + delta) * 100) / 100);
    if (next !== current) {
      sectorUpdates.push({
        filter: { _id: sector._id },
        update: { $set: { wageLevel: next, updatedAt: now } },
      });
      adjustments += 1;
    }
  }
  return adjustments;
}
