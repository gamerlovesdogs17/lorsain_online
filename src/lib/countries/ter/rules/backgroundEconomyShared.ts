import type { TerenaBackgroundRiskTier } from "@/lib/db/types/backgroundEconomy";
import snapshot from "../data/terena_provisional_economy_2028.json";

export const TERENA_BACKGROUND_RULES = {
  turnsPerYear: 48,
  businessSpreadPp: 2,
  householdSpreadPp: 2.25,
  depositSpreadPp: 1.5,
  rateAdjustmentPerTurn: 0.25,
  householdConsumptionPropensity: 0.82,
  householdConsumptionRateSensitivity: 0.02,
  businessTaxShare: 0.3,
  householdBenefitsShare: 0.6,
  investmentRateSensitivity: 0.25,
  businessTermTurns: 96,
  householdTermTurns: 120,
  businessOriginationCapRate: 0.03,
  householdOriginationCapRate: 0.01,
  originationRateSensitivity: 0.08,
  minimumReserveRatio: 0.05,
  minimumCapitalRatio: 0.08,
  householdRiskWeight: 0.75,
  provisionPerformingRate: 0.01,
  provisionDelinquentRate: 0.1,
  provisionBuildPerTurn: 0.25,
  defaultArrearsTurns: 8,
  defaultLayoffShare: 0.1,
  centralBankPenaltySpreadPp: 1,
  investmentCapacityYield: 2,
  recentCycleLimit: 8,
  managerPriceSensitivity: 1.5,
  managerPriceStep: 0.01,
  managerMaxPricePosture: 0.1,
  managerLayoffShare: 0.01,
  managerHireShare: 0.005,
  managerMinimumEmploymentShare: 0.1,
  managerUtilizationHigh: 1.05,
  managerUtilizationLow: 0.92,
  managerHireUtilization: 0.98,
  managerInvestmentBoost: 1.2,
  managerInvestmentCut: 0.5,
  managerPriceStreakTurns: 4,
  managerStaffStreakTurns: 4,
  managerActionCooldownTurns: 6,
  operatingSurplusPayoutShare: 0.65,
  impairmentLossShare: 0.4,
  restructureForgivenessShare: 0.35,
  recoverySharePerTurn: 0.02,
  recoveryGraduationTurns: 12,
  provisionRecoveringRate: 0.05,
  provisionImpairedRate: 0.5,
  privateRecapitalizationSharePerTurn: 0.03,
  insolventRecapitalizationSharePerTurn: 0.01,
  businessExitCapacityShare: 0.1,
  businessEntryCapacitySharePerTurn: 0.1,
  newEntrantOriginationShare: 0.02,
} as const;

/** Provisional input weights from buyer sector to supplying sectors. */
const RAW_INTERMEDIATE_INPUT_MATRIX: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  agriculture: {
    chemical_industries: 0.25,
    energy: 0.15,
    logistics: 0.15,
    manufacturing: 0.15,
    financial: 0.1,
    real_estate: 0.1,
    telecommunications: 0.1,
  },
  manufacturing: {
    extraction: 0.25,
    chemical_industries: 0.15,
    energy: 0.15,
    logistics: 0.15,
    real_estate: 0.1,
    financial: 0.08,
    telecommunications: 0.07,
    manufacturing: 0.05,
  },
  retail: {
    manufacturing: 0.3,
    agriculture: 0.2,
    logistics: 0.2,
    real_estate: 0.12,
    financial: 0.08,
    telecommunications: 0.1,
  },
  construction: {
    manufacturing: 0.3,
    extraction: 0.2,
    chemical_industries: 0.12,
    real_estate: 0.15,
    financial: 0.08,
    logistics: 0.1,
    energy: 0.05,
  },
  energy: {
    extraction: 0.4,
    manufacturing: 0.15,
    logistics: 0.15,
    financial: 0.1,
    real_estate: 0.1,
    telecommunications: 0.1,
  },
  financial: {
    technology: 0.3,
    telecommunications: 0.25,
    real_estate: 0.25,
    media: 0.1,
    healthcare: 0.1,
  },
  healthcare: {
    manufacturing: 0.3,
    chemical_industries: 0.2,
    technology: 0.15,
    logistics: 0.1,
    real_estate: 0.1,
    financial: 0.08,
    telecommunications: 0.07,
  },
  technology: {
    manufacturing: 0.25,
    energy: 0.15,
    telecommunications: 0.2,
    financial: 0.15,
    real_estate: 0.15,
    logistics: 0.1,
  },
  logistics: {
    energy: 0.3,
    manufacturing: 0.2,
    extraction: 0.1,
    real_estate: 0.15,
    financial: 0.1,
    telecommunications: 0.15,
  },
  real_estate: {
    construction: 0.35,
    manufacturing: 0.15,
    financial: 0.2,
    energy: 0.1,
    telecommunications: 0.1,
    real_estate: 0.1,
  },
  chemical_industries: {
    extraction: 0.35,
    energy: 0.2,
    manufacturing: 0.15,
    logistics: 0.12,
    financial: 0.08,
    real_estate: 0.06,
    telecommunications: 0.04,
  },
  telecommunications: {
    manufacturing: 0.25,
    energy: 0.2,
    construction: 0.15,
    financial: 0.15,
    real_estate: 0.15,
    technology: 0.1,
  },
  media: {
    technology: 0.3,
    telecommunications: 0.3,
    financial: 0.12,
    real_estate: 0.13,
    manufacturing: 0.15,
  },
  defense: {
    manufacturing: 0.35,
    chemical_industries: 0.12,
    extraction: 0.1,
    technology: 0.15,
    logistics: 0.1,
    financial: 0.08,
    real_estate: 0.05,
    telecommunications: 0.05,
  },
  extraction: {
    manufacturing: 0.25,
    energy: 0.2,
    chemical_industries: 0.12,
    logistics: 0.15,
    financial: 0.1,
    real_estate: 0.1,
    telecommunications: 0.08,
  },
};

export const INTERMEDIATE_INPUT_SHARE: Readonly<Record<string, number>> = {
  agriculture: 0.35,
  manufacturing: 0.5,
  retail: 0.22,
  construction: 0.45,
  energy: 0.3,
  financial: 0.2,
  healthcare: 0.25,
  technology: 0.25,
  logistics: 0.4,
  real_estate: 0.2,
  chemical_industries: 0.5,
  telecommunications: 0.28,
  media: 0.22,
  defense: 0.45,
  extraction: 0.3,
};

function buildBalancedIntermediateMatrix(): Record<string, Record<string, number>> {
  const types = snapshot.sectors.map((row) => row.type);
  const valueAdded = new Map(snapshot.sectors.map((row) => [row.type, row.annualValueAddedTrn]));
  const targets = types.map((type) => {
    const share = INTERMEDIATE_INPUT_SHARE[type] ?? 0.25;
    return ((valueAdded.get(type) ?? 0) * share) / Math.max(0.1, 1 - share);
  });
  const targetTotal = targets.reduce((sum, value) => sum + value, 0) || 1;
  const targetShares = targets.map((value) => value / targetTotal);
  const matrix = types.map((buyer) =>
    types.map((supplier) => 0.01 + (RAW_INTERMEDIATE_INPUT_MATRIX[buyer]?.[supplier] ?? 0))
  );
  for (let iteration = 0; iteration < 500; iteration += 1) {
    for (let i = 0; i < types.length; i += 1) {
      const rowSum = matrix[i].reduce((sum, value) => sum + value, 0);
      if (rowSum > 0)
        for (let j = 0; j < types.length; j += 1) matrix[i][j] *= targetShares[i] / rowSum;
    }
    for (let j = 0; j < types.length; j += 1) {
      const columnSum = matrix.reduce((sum, row) => sum + row[j], 0);
      if (columnSum > 0)
        for (let i = 0; i < types.length; i += 1) matrix[i][j] *= targetShares[j] / columnSum;
    }
  }
  const balanced: Record<string, Record<string, number>> = {};
  for (let i = 0; i < types.length; i += 1) {
    balanced[types[i]] = {};
    for (let j = 0; j < types.length; j += 1) balanced[types[i]][types[j]] = matrix[i][j];
  }
  return balanced;
}

export const INTERMEDIATE_INPUT_MATRIX: Readonly<Record<string, Readonly<Record<string, number>>>> =
  buildBalancedIntermediateMatrix();

export const CAPITAL_GOODS_WEIGHTS: Readonly<Record<string, number>> = {
  construction: 0.34,
  manufacturing: 0.36,
  technology: 0.1,
  extraction: 0.06,
  logistics: 0.06,
  energy: 0.04,
  financial: 0.02,
  telecommunications: 0.02,
};

export const RISK: Record<TerenaBackgroundRiskTier, { premiumPp: number; riskWeight: number }> = {
  low: { premiumPp: 0.5, riskWeight: 0.75 },
  medium: { premiumPp: 1.25, riskWeight: 1 },
  high: { premiumPp: 2.5, riskWeight: 1.25 },
};

export const TERENA_SECTOR_RISK_TIER: Readonly<Record<string, TerenaBackgroundRiskTier>> = {
  agriculture: "medium",
  manufacturing: "medium",
  retail: "medium",
  construction: "high",
  energy: "low",
  financial: "medium",
  healthcare: "low",
  technology: "low",
  logistics: "medium",
  real_estate: "high",
  chemical_industries: "medium",
  telecommunications: "low",
  media: "medium",
  defense: "medium",
  extraction: "high",
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizedWeights(values: readonly number[]): number[] {
  const positive = values.map((value) => (Number.isFinite(value) && value > 0 ? value : 0));
  const sum = positive.reduce((acc, value) => acc + value, 0);
  if (sum > 0) return positive.map((value) => value / sum);
  const count = values.length;
  return count > 0 ? values.map(() => 1 / count) : [];
}

export function allocateInteger(total: number, weights: readonly number[]): number[] {
  if (!Number.isSafeInteger(total) || total < 0)
    throw new Error("Allocation total must be a nonnegative safe integer");
  if (weights.length === 0) throw new Error("Allocation requires weights");
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  if (weights.some((weight) => !Number.isFinite(weight) || weight < 0) || !(sum > 0))
    throw new Error("Allocation weights must be finite, nonnegative and sum above zero");
  const raw = weights.map((weight) => (total * weight) / sum);
  const out = raw.map(Math.floor);
  let remaining = total - out.reduce((acc, value) => acc + value, 0);
  const order = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let k = 0; remaining > 0; k += 1, remaining -= 1) out[order[k % order.length].index] += 1;
  return out;
}

/** Splits a finite total across weights, putting the rounding residual on the largest weight. */
export function allocateFloat(total: number, weights: readonly number[]): number[] {
  if (weights.length === 0) throw new Error("Allocation requires weights");
  if (!Number.isFinite(total)) throw new Error("Allocation total must be finite");
  const normalized = normalizedWeights(weights);
  const out = normalized.map((weight) => total * weight);
  const residual = total - out.reduce((acc, value) => acc + value, 0);
  let target = 0;
  for (let index = 1; index < normalized.length; index += 1) {
    if (normalized[index] > normalized[target]) target = index;
  }
  out[target] += residual;
  return out;
}

/**
 * Applies a signed cash flow to region balances without overdrawing any region.
 * A negative delta pays down balances by weight, then draws any remainder from
 * remaining balances. Returns the signed amount applied per region and the part
 * that could not be paid.
 */
export function applySignedRegionFlow(
  balances: number[],
  delta: number,
  weights: readonly number[]
): { applied: number[]; shortfall: number } {
  const count = balances.length;
  if (count === 0) return { applied: [], shortfall: delta < 0 ? -delta : 0 };
  const normalized = normalizedWeights(weights);
  if (delta >= 0) {
    const amounts = allocateFloat(delta, normalized);
    for (let index = 0; index < count; index += 1) balances[index] += amounts[index];
    return { applied: amounts, shortfall: 0 };
  }
  const totalNeed = -delta;
  const paid = new Array<number>(count).fill(0);
  for (let index = 0; index < count; index += 1) {
    const target = totalNeed * normalized[index];
    const pay = Math.min(target, Math.max(0, balances[index]));
    paid[index] = pay;
    balances[index] -= pay;
  }
  let remaining = totalNeed - paid.reduce((acc, value) => acc + value, 0);
  if (remaining > 1e-9) {
    const order = normalized
      .map((weight, index) => ({ index, weight }))
      .sort((a, b) => b.weight - a.weight || balances[b.index] - balances[a.index]);
    for (const { index } of order) {
      if (remaining <= 1e-9) break;
      const pay = Math.min(remaining, Math.max(0, balances[index]));
      if (pay <= 0) continue;
      paid[index] += pay;
      balances[index] -= pay;
      remaining -= pay;
    }
  }
  const shortfall = Math.max(0, remaining);
  return { applied: paid.map((value) => -value), shortfall };
}
