import type {
  TerenaBackgroundSectorDoc,
  TerenaBackgroundSectorRegion,
} from "@/lib/db/types/backgroundEconomy";
import {
  INTERMEDIATE_INPUT_MATRIX,
  INTERMEDIATE_INPUT_SHARE,
  TERENA_BACKGROUND_RULES,
  allocateFloat,
  allocateInteger,
  applySignedRegionFlow,
  clamp,
  normalizedWeights,
} from "./backgroundEconomyShared";

export function checkFiniteNonNegative(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0)
    throw new Error(`Background economy ${name} must be finite and nonnegative`);
}

export function regionConditionsWeight(
  regionId: string,
  conditions: ReadonlyMap<string, number>
): number {
  return clamp((conditions.get(regionId) ?? 100) / 100, 0.5, 1.5);
}

export function reallocateSectorWorkforce(
  sector: TerenaBackgroundSectorDoc,
  nextEmployees: number,
  weightOf: (region: TerenaBackgroundSectorRegion) => number
): void {
  const regions = sector.regions;
  const totalEmployees = regions.reduce((sum, row) => sum + row.employees, 0);
  if (totalEmployees <= 0 || nextEmployees >= totalEmployees) {
    if (nextEmployees <= totalEmployees) return;
    const weights = normalizedWeights(
      regions.map((row) => (row.employees > 0 ? row.employees : 1) * Math.max(0.05, weightOf(row)))
    );
    const allocated = allocateInteger(nextEmployees, weights);
    const averageWage =
      sector.employees > 0 ? sector.annualLabourIncomeLocal / sector.employees : 0;
    let labourSum = 0;
    for (let index = 0; index < regions.length; index += 1) {
      const region = regions[index];
      const before = region.employees;
      const after = allocated[index];
      region.annualLabourIncomeLocal =
        before > 0 ? region.annualLabourIncomeLocal * (after / before) : averageWage * after;
      region.employees = after;
      labourSum += region.annualLabourIncomeLocal;
    }
    sector.employees = allocated.reduce((sum, value) => sum + value, 0);
    sector.annualLabourIncomeLocal = labourSum;
    return;
  }
  const weights = normalizedWeights(
    regions.map((row) => (row.employees > 0 ? row.employees : 1) * Math.max(0.05, weightOf(row)))
  );
  const allocated = allocateInteger(nextEmployees, weights);
  const averageWage = sector.employees > 0 ? sector.annualLabourIncomeLocal / sector.employees : 0;
  let labourSum = 0;
  for (let index = 0; index < regions.length; index += 1) {
    const region = regions[index];
    const before = region.employees;
    const after = allocated[index];
    region.annualLabourIncomeLocal =
      before > 0 ? region.annualLabourIncomeLocal * (after / before) : averageWage * after;
    region.employees = after;
    labourSum += region.annualLabourIncomeLocal;
  }
  sector.employees = allocated.reduce((sum, value) => sum + value, 0);
  sector.annualLabourIncomeLocal = labourSum;
}

export function ensureSectorCreditFields(sector: TerenaBackgroundSectorDoc): void {
  const share = INTERMEDIATE_INPUT_SHARE[sector.sectorType] ?? 0.25;
  if (!Number.isFinite(sector.annualGrossOutputLocal) || !sector.annualGrossOutputLocal) {
    const gross = sector.annualValueAddedLocal / Math.max(0.1, 1 - share);
    sector.annualGrossOutputLocal = gross;
    sector.annualIntermediateConsumptionLocal = gross * share;
  }
  const legacyDefaulted = sector.loanStatus === "defaulted";
  sector.performingLoansLocal ??= legacyDefaulted ? 0 : Math.max(0, sector.loansLocal);
  sector.delinquentLoansLocal ??= 0;
  sector.impairedLoansLocal ??= legacyDefaulted ? Math.max(0, sector.loansLocal) : 0;
  sector.recoveringLoansLocal ??= 0;
  if (legacyDefaulted && (sector.loansLocal ?? 0) <= 0.01) {
    sector.performingLoansLocal = 0;
    sector.impairedLoansLocal = 0;
  }
  const cohortSum =
    (sector.performingLoansLocal ?? 0) +
    (sector.delinquentLoansLocal ?? 0) +
    (sector.impairedLoansLocal ?? 0) +
    (sector.recoveringLoansLocal ?? 0);
  const gap = (sector.loansLocal ?? 0) - cohortSum;
  if (Math.abs(gap) > 0.01) {
    sector.performingLoansLocal = Math.max(0, (sector.performingLoansLocal ?? 0) + gap);
  }
  if (legacyDefaulted && (sector.loansLocal ?? 0) > 0.01) sector.loanStatus = "impaired";
  sector.writtenOffClaimsLocal ??= 0;
  sector.legalForgivenessLocal ??= 0;
  sector.recoveriesCumulativeLocal ??= 0;
  sector.recoveryCleanTurns ??= 0;
  sector.pricePressureStreak ??= 0;
  sector.priceReliefStreak ??= 0;
  sector.staffingStressStreak ??= 0;
  sector.staffingBoomStreak ??= 0;
  sector.lastStaffingAction ??= null;
  sector.exitedCapacityLocal ??= 0;
  reconcileLegacyRegionBalances(sector);
}

/**
 * Earlier development worlds could zero or clamp a sector total without
 * updating its regional cells. Align cells to the authoritative sector total
 * without changing any national total or the bank book.
 */
function reconcileLegacyRegionBalances(sector: TerenaBackgroundSectorDoc): void {
  if (!Array.isArray(sector.regions) || sector.regions.length === 0) return;
  const align = (key: "depositsLocal" | "loansLocal", target: number) => {
    const regions = sector.regions;
    const sum = regions.reduce((accumulator, row) => accumulator + (row[key] ?? 0), 0);
    if (Math.abs(sum - target) <= Math.max(0.05, Math.abs(target) * 1e-9)) return;
    if (sum > 0) {
      const factor = target / sum;
      let running = 0;
      for (const row of regions) {
        row[key] = (row[key] ?? 0) * factor;
        running += row[key];
      }
      const residual = target - running;
      if (Math.abs(residual) > 0) {
        let largest = regions[0];
        for (const row of regions) if (row[key] > largest[key]) largest = row;
        largest[key] = Math.max(0, largest[key] + residual);
      }
      return;
    }
    if (target <= 0) {
      for (const row of regions) row[key] = 0;
      return;
    }
    const weights = normalizedWeights(
      regions.map((row) => Math.max(0, row.annualValueAddedLocal) || 1)
    );
    const amounts = allocateFloat(target, weights);
    regions.forEach((row, index) => {
      row[key] = amounts[index];
    });
  };
  align("depositsLocal", Math.max(0, sector.depositsLocal));
  align("loansLocal", Math.max(0, sector.loansLocal));
}

/** Buyer input payments are recycled to suppliers so aggregate business cash is unchanged. */
export function settleIntermediateTrade(sectors: TerenaBackgroundSectorDoc[]): void {
  const rules = TERENA_BACKGROUND_RULES;
  const inputPaidByBuyer = new Map<string, number>();
  for (const sector of sectors) {
    const share = INTERMEDIATE_INPUT_SHARE[sector.sectorType] ?? 0.25;
    const grossOutputAnnual =
      sector.annualGrossOutputLocal ?? sector.annualValueAddedLocal / Math.max(0.1, 1 - share);
    const activity = clamp(sector.capacityUtilizationLastTurn ?? 1, 0.4, 1.15);
    const planned = (grossOutputAnnual / rules.turnsPerYear) * share * activity;
    const available = Math.max(0, sector.depositsLocal);
    const paid = Math.min(planned, available);
    const weights = normalizedWeights(
      sector.regions.map((row) => Math.max(0, row.annualValueAddedLocal))
    );
    const balances = sector.regions.map((row) => row.depositsLocal);
    const flow = applySignedRegionFlow(balances, -paid, weights);
    let actual = 0;
    for (let index = 0; index < sector.regions.length; index += 1) {
      sector.regions[index].depositsLocal = Math.max(0, balances[index]);
      actual += -flow.applied[index];
    }
    sector.depositsLocal = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    sector.intermediateConsumptionLastTurnLocal = actual;
    sector.unpaidInputsLocal = Math.max(0, planned - actual);
    inputPaidByBuyer.set(sector.sectorType, actual);
  }
  for (const supplier of sectors) {
    let sales = 0;
    for (const buyer of sectors) {
      const row = INTERMEDIATE_INPUT_MATRIX[buyer.sectorType];
      const weight = row?.[supplier.sectorType] ?? 0;
      if (weight <= 0) continue;
      const rowTotal = Object.values(row ?? {}).reduce((sum, value) => sum + value, 0);
      if (rowTotal <= 0) continue;
      sales += (inputPaidByBuyer.get(buyer.sectorType) ?? 0) * (weight / rowTotal);
    }
    if (sales > 0) {
      const weights = normalizedWeights(
        supplier.regions.map((row) => Math.max(0, row.annualValueAddedLocal))
      );
      const amounts = allocateFloat(sales, weights);
      for (let index = 0; index < supplier.regions.length; index += 1) {
        supplier.regions[index].depositsLocal += amounts[index];
        supplier.regions[index].intermediateSalesLastTurnLocal = amounts[index];
      }
      supplier.depositsLocal = supplier.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    }
    supplier.intermediateSalesLastTurnLocal = sales;
  }
}

/** Managers act only after sustained streaks and respect a cooldown between actions. */
export function advanceSectorManagers(
  sectors: TerenaBackgroundSectorDoc[],
  turn: number,
  regionConditions: ReadonlyMap<string, number>
): void {
  const rules = TERENA_BACKGROUND_RULES;
  for (const sector of sectors) {
    const monthlyPayroll = sector.annualLabourIncomeLocal / rules.turnsPerYear;
    const utilization = sector.capacityUtilizationLastTurn ?? 0;
    let posture = clamp(
      sector.pricingPosture ?? 0,
      -rules.managerMaxPricePosture,
      rules.managerMaxPricePosture
    );
    const priceStress = sector.wageArrearsLocal > 0 || utilization > rules.managerUtilizationHigh;
    const priceRelief =
      utilization < rules.managerUtilizationLow && sector.depositsLocal > monthlyPayroll;
    if (priceStress) {
      sector.pricePressureStreak = (sector.pricePressureStreak ?? 0) + 1;
      sector.priceReliefStreak = 0;
    } else if (priceRelief) {
      sector.priceReliefStreak = (sector.priceReliefStreak ?? 0) + 1;
      sector.pricePressureStreak = 0;
    } else {
      sector.pricePressureStreak = 0;
      sector.priceReliefStreak = 0;
    }
    const priceCooldownReady =
      sector.lastPriceActionTurn === undefined ||
      turn - sector.lastPriceActionTurn >= rules.managerActionCooldownTurns;
    if (priceCooldownReady && (sector.pricePressureStreak ?? 0) >= rules.managerPriceStreakTurns) {
      posture = Math.min(rules.managerMaxPricePosture, posture + rules.managerPriceStep);
      sector.pricePressureStreak = 0;
      sector.lastPriceActionTurn = turn;
    } else if (
      priceCooldownReady &&
      (sector.priceReliefStreak ?? 0) >= rules.managerPriceStreakTurns
    ) {
      posture = Math.max(-rules.managerMaxPricePosture, posture - rules.managerPriceStep);
      sector.priceReliefStreak = 0;
      sector.lastPriceActionTurn = turn;
    }
    sector.pricingPosture = posture;
    const staffStress = sector.wageArrearsLocal > 0 || sector.depositsLocal < monthlyPayroll * 0.5;
    const canHire =
      (sector.loanStatus === "performing" || sector.loanStatus === "recovering") &&
      utilization > rules.managerHireUtilization &&
      sector.depositsLocal > monthlyPayroll * 2;
    if (staffStress) {
      sector.staffingStressStreak = (sector.staffingStressStreak ?? 0) + 1;
      sector.staffingBoomStreak = 0;
    } else if (canHire) {
      sector.staffingBoomStreak = (sector.staffingBoomStreak ?? 0) + 1;
      sector.staffingStressStreak = 0;
    } else {
      sector.staffingStressStreak = 0;
      sector.staffingBoomStreak = 0;
    }
    const staffCooldownReady =
      sector.lastStaffingActionTurn === undefined ||
      turn - sector.lastStaffingActionTurn >= rules.managerActionCooldownTurns;
    if (sector.loanStatus !== "impaired" && sector.employees > 0 && staffCooldownReady) {
      const floorEmployees = Math.max(
        1,
        Math.floor(sector.openingEmployees * rules.managerMinimumEmploymentShare)
      );
      if ((sector.staffingStressStreak ?? 0) >= rules.managerStaffStreakTurns) {
        const layoffs = Math.max(1, Math.floor(sector.employees * rules.managerLayoffShare));
        const nextEmployees = Math.max(floorEmployees, sector.employees - layoffs);
        if (nextEmployees < sector.employees) {
          reallocateSectorWorkforce(
            sector,
            nextEmployees,
            (region) => 2 - regionConditionsWeight(region.regionId, regionConditions)
          );
          sector.lastStaffingActionTurn = turn;
          sector.lastStaffingAction = "layoff";
        }
        sector.staffingStressStreak = 0;
      } else if ((sector.staffingBoomStreak ?? 0) >= rules.managerStaffStreakTurns) {
        const hires = Math.max(1, Math.floor(sector.employees * rules.managerHireShare));
        reallocateSectorWorkforce(sector, sector.employees + hires, (region) =>
          regionConditionsWeight(region.regionId, regionConditions)
        );
        sector.lastStaffingActionTurn = turn;
        sector.lastStaffingAction = "hire";
        sector.staffingBoomStreak = 0;
      }
    }
  }
}
