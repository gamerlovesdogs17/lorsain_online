import type {
  CorporateDistressStage,
  CorporateWorkoutClaim,
  CorporateWorkoutEvent,
  CorporateWorkoutPlan,
  CorporateWorkoutState,
} from "@/lib/db/types/corporateWorkout";
import type { Corporation } from "@/lib/db/types/corporation";

export const CORPORATE_WORKOUT_RULES = {
  impairmentGraceTurns: 6,
  liquidationGraceTurns: 12,
  recoveryTurnsRequired: 12,
  minimumHaircutPercent: 20,
  maximumHaircutPercent: 75,
  sustainedEarningsMultiple: 2,
  liquidationAssetFloorShare: 0.5,
  maxRestructuringsBeforeLiquidation: 2,
  bankLoanTermExtensionTurns: 24,
  bankLoanRateReliefFactor: 0.8,
  historyLimit: 24,
} as const;

export interface CorporateDistressInput {
  liquidCapitalLocal: number;
  localPerAnchor: number;
  payablesAnchor: number;
  operatingArrearsAnchor: number;
  taxArrearsAnchor: number;
  bankLoansAnchor: number;
  bondDebtAnchor: number;
  assetBookAnchor: number;
  annualEarningsAnchor: number;
  hasDefaultedLoan: boolean;
  hasDefaultedBond: boolean;
  hasStuckPayables: boolean;
  turn: number;
  ownerKind: "player" | "npp";
  prior?: CorporateWorkoutState;
}

export interface CorporateDistressAssessment {
  stage: CorporateDistressStage;
  distressTurns: number;
  cleanTurns: number;
  sinceTurn: number;
  cashAnchor: number;
  totalDebtAnchor: number;
  netWorthAnchor: number;
  recovered: boolean;
  relapsed: boolean;
  shouldAutoRestructure: boolean;
  shouldAutoLiquidate: boolean;
  canPlayerRestructure: boolean;
  canPlayerLiquidate: boolean;
}

export interface RestructureClaimInput {
  kind: "supplier" | "bank";
  claimId: string;
  creditorId: string;
  creditorName?: string;
  currency?: string;
  amountAnchor: number;
  amountLocal?: number;
  alreadyWrittenOff?: boolean;
}

export interface CorporateRestructureInput {
  claims: readonly RestructureClaimInput[];
  cashAnchor: number;
  assetBookAnchor: number;
  netWorthAnchor: number;
  annualEarningsAnchor: number;
  priorRestructuringCount: number;
  turn: number;
  planId: string;
}

export type CorporateRestructureResult =
  { ok: true; plan: CorporateWorkoutPlan } | { ok: false; reason: string };

export interface CorporateRecoveryObservation {
  claimId: string;
  remainingAnchor: number;
}

function finite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

function nonNegative(value: number): number {
  return Math.max(0, finite(value));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function allocateExact(total: number, weights: readonly number[]): number[] {
  const positive = weights.map((weight) => Math.max(0, finite(weight)));
  const sum = positive.reduce((acc, value) => acc + value, 0);
  if (!(total > 0)) return positive.map(() => 0);
  if (!(sum > 0)) return positive.map((_, index) => (index === 0 ? total : 0));
  const raw = positive.map((weight) => (total * weight) / sum);
  const out = raw.map(Math.floor);
  const remainder = total - out.reduce((acc, value) => acc + value, 0);
  out[0] += remainder;
  return out.map((value) => Math.min(value, total));
}

export function appendWorkoutEvent(
  history: readonly CorporateWorkoutEvent[] | undefined,
  event: CorporateWorkoutEvent
): CorporateWorkoutEvent[] {
  return [...(history ?? []), event].slice(-CORPORATE_WORKOUT_RULES.historyLimit);
}

/** Classifies distress from persisted cash, debt and earnings. No state is mutated. */
export function assessCorporateDistress(
  input: CorporateDistressInput
): CorporateDistressAssessment {
  const rate = input.localPerAnchor;
  if (!Number.isFinite(rate) || rate <= 0)
    throw new Error("Corporate distress requires a valid FX rate");
  const prior = input.prior;
  const cashAnchor = finite(input.liquidCapitalLocal) / rate;
  const totalDebtAnchor =
    nonNegative(input.payablesAnchor) +
    nonNegative(input.operatingArrearsAnchor) +
    nonNegative(input.taxArrearsAnchor) +
    nonNegative(input.bankLoansAnchor) +
    nonNegative(input.bondDebtAnchor);
  const assetBookAnchor = nonNegative(input.assetBookAnchor);
  const netWorthAnchor = cashAnchor + assetBookAnchor - totalDebtAnchor;
  const defaults = input.hasDefaultedLoan || input.hasDefaultedBond;
  const liquidityStress = cashAnchor < 0 || defaults || input.hasStuckPayables;
  const distressed = liquidityStress || netWorthAnchor < 0;
  const sinceTurn = prior && prior.stage !== "performing" ? prior.sinceTurn : input.turn;

  if (prior?.stage === "liquidating") {
    return {
      stage: "liquidating",
      distressTurns: (prior.distressTurns ?? 0) + 1,
      cleanTurns: 0,
      sinceTurn,
      cashAnchor,
      totalDebtAnchor,
      netWorthAnchor,
      recovered: false,
      relapsed: false,
      shouldAutoRestructure: false,
      shouldAutoLiquidate: input.ownerKind === "npp",
      canPlayerRestructure: false,
      canPlayerLiquidate: true,
    };
  }

  if (prior && (prior.stage === "restructuring" || prior.stage === "recovering")) {
    if (cashAnchor < 0 || defaults) {
      const distressTurns = (prior.distressTurns ?? 0) + 1;
      return {
        stage: "impaired",
        distressTurns,
        cleanTurns: 0,
        sinceTurn,
        cashAnchor,
        totalDebtAnchor,
        netWorthAnchor,
        recovered: false,
        relapsed: true,
        shouldAutoRestructure:
          input.ownerKind === "npp" &&
          (prior.restructuringCount ?? 0) <
            CORPORATE_WORKOUT_RULES.maxRestructuringsBeforeLiquidation,
        shouldAutoLiquidate:
          input.ownerKind === "npp" &&
          (prior.restructuringCount ?? 0) >=
            CORPORATE_WORKOUT_RULES.maxRestructuringsBeforeLiquidation,
        canPlayerRestructure: true,
        canPlayerLiquidate:
          (prior.restructuringCount ?? 0) >=
          CORPORATE_WORKOUT_RULES.maxRestructuringsBeforeLiquidation,
      };
    }
    const required =
      prior.plan?.recoveryTurnsRequired ?? CORPORATE_WORKOUT_RULES.recoveryTurnsRequired;
    const cleanTurns = input.hasStuckPayables
      ? (prior.cleanTurns ?? 0)
      : (prior.cleanTurns ?? 0) + 1;
    if (cleanTurns >= required) {
      return {
        stage: "performing",
        distressTurns: 0,
        cleanTurns: 0,
        sinceTurn: input.turn,
        cashAnchor,
        totalDebtAnchor,
        netWorthAnchor,
        recovered: true,
        relapsed: false,
        shouldAutoRestructure: false,
        shouldAutoLiquidate: false,
        canPlayerRestructure: false,
        canPlayerLiquidate: false,
      };
    }
    return {
      stage: "recovering",
      distressTurns: prior.distressTurns ?? 0,
      cleanTurns,
      sinceTurn,
      cashAnchor,
      totalDebtAnchor,
      netWorthAnchor,
      recovered: false,
      relapsed: false,
      shouldAutoRestructure: false,
      shouldAutoLiquidate: false,
      canPlayerRestructure: false,
      canPlayerLiquidate: false,
    };
  }

  if (!distressed) {
    return {
      stage: "performing",
      distressTurns: 0,
      cleanTurns: 0,
      sinceTurn: input.turn,
      cashAnchor,
      totalDebtAnchor,
      netWorthAnchor,
      recovered: prior != null && prior.stage !== "performing",
      relapsed: false,
      shouldAutoRestructure: false,
      shouldAutoLiquidate: false,
      canPlayerRestructure: false,
      canPlayerLiquidate: false,
    };
  }

  const distressTurns = prior && prior.stage !== "performing" ? (prior.distressTurns ?? 0) + 1 : 1;
  const deepInsolvency =
    assetBookAnchor > 0
      ? netWorthAnchor < -assetBookAnchor * CORPORATE_WORKOUT_RULES.liquidationAssetFloorShare
      : cashAnchor < 0 && distressTurns >= CORPORATE_WORKOUT_RULES.liquidationGraceTurns;
  const restructurings = prior?.restructuringCount ?? 0;
  if (deepInsolvency) {
    return {
      stage: "liquidating",
      distressTurns,
      cleanTurns: 0,
      sinceTurn,
      cashAnchor,
      totalDebtAnchor,
      netWorthAnchor,
      recovered: false,
      relapsed: false,
      shouldAutoRestructure: false,
      shouldAutoLiquidate: input.ownerKind === "npp",
      canPlayerRestructure: false,
      canPlayerLiquidate: true,
    };
  }
  if (netWorthAnchor < 0 || distressTurns >= CORPORATE_WORKOUT_RULES.impairmentGraceTurns) {
    return {
      stage: "impaired",
      distressTurns,
      cleanTurns: 0,
      sinceTurn,
      cashAnchor,
      totalDebtAnchor,
      netWorthAnchor,
      recovered: false,
      relapsed: false,
      shouldAutoRestructure:
        input.ownerKind === "npp" &&
        restructurings < CORPORATE_WORKOUT_RULES.maxRestructuringsBeforeLiquidation,
      shouldAutoLiquidate:
        input.ownerKind === "npp" &&
        restructurings >= CORPORATE_WORKOUT_RULES.maxRestructuringsBeforeLiquidation,
      canPlayerRestructure: true,
      canPlayerLiquidate:
        restructurings >= CORPORATE_WORKOUT_RULES.maxRestructuringsBeforeLiquidation,
    };
  }
  return {
    stage: "delinquent",
    distressTurns,
    cleanTurns: 0,
    sinceTurn,
    cashAnchor,
    totalDebtAnchor,
    netWorthAnchor,
    recovered: false,
    relapsed: false,
    shouldAutoRestructure: false,
    shouldAutoLiquidate: false,
    canPlayerRestructure: distressTurns >= 3,
    canPlayerLiquidate: false,
  };
}

/**
 * Builds a pro-rata debt restructuring over supplier claims and bank loans.
 * Legal forgiveness cancels the contractual claim. Accounting write-off is the
 * carrying value a creditor removes now: banks remove performing loans, while
 * already defaulted loans were written down before this plan.
 */
export function buildCorporateRestructurePlan(
  input: CorporateRestructureInput
): CorporateRestructureResult {
  const claims = input.claims
    .map((claim) => ({ ...claim, amountAnchor: nonNegative(claim.amountAnchor) }))
    .filter((claim) => claim.amountAnchor > 0);
  const total = claims.reduce((sum, claim) => sum + claim.amountAnchor, 0);
  if (claims.length === 0 || !(total > 0))
    return { ok: false, reason: "There are no supplier or bank claims to restructure." };
  const sustainable =
    Math.max(0, finite(input.annualEarningsAnchor)) *
      CORPORATE_WORKOUT_RULES.sustainedEarningsMultiple +
    Math.max(0, finite(input.cashAnchor)) * 0.25 +
    Math.max(0, finite(input.assetBookAnchor)) * 0.15;
  const deficitRatio = clamp(-finite(input.netWorthAnchor) / total, 0, 1);
  const capacityRatio = clamp(Math.max(0, total - sustainable) / total, 0, 1);
  const rawPercent =
    CORPORATE_WORKOUT_RULES.minimumHaircutPercent +
    45 * deficitRatio +
    30 * capacityRatio +
    5 * Math.max(0, input.priorRestructuringCount);
  const haircutPercent = clamp(
    rawPercent,
    CORPORATE_WORKOUT_RULES.minimumHaircutPercent,
    CORPORATE_WORKOUT_RULES.maximumHaircutPercent
  );
  const forgivenessTotal = (total * haircutPercent) / 100;
  const forgivenAmounts = allocateExact(
    forgivenessTotal,
    claims.map((claim) => claim.amountAnchor)
  );
  let legalForgivenessAnchor = 0;
  let bankAccountingWriteOffAnchor = 0;
  let supplierClaimReductionAnchor = 0;
  let bankRebookedAnchor = 0;
  const planClaims: CorporateWorkoutClaim[] = claims.map((claim, index) => {
    const forgivenAnchor = Math.min(claim.amountAnchor, forgivenAmounts[index]);
    const remainingAnchor = Math.max(0, claim.amountAnchor - forgivenAnchor);
    const alreadyWrittenOff = claim.kind === "bank" && claim.alreadyWrittenOff === true;
    const accountingWriteOffAnchor =
      claim.kind === "bank" && !alreadyWrittenOff ? forgivenAnchor : 0;
    const remainingLocal =
      claim.amountLocal !== undefined && claim.amountAnchor > 0
        ? claim.amountLocal * (remainingAnchor / claim.amountAnchor)
        : undefined;
    legalForgivenessAnchor += forgivenAnchor;
    bankAccountingWriteOffAnchor += accountingWriteOffAnchor;
    if (claim.kind === "supplier") supplierClaimReductionAnchor += forgivenAnchor;
    if (alreadyWrittenOff) bankRebookedAnchor += remainingAnchor;
    return {
      kind: claim.kind,
      claimId: claim.claimId,
      creditorId: claim.creditorId,
      ...(claim.creditorName ? { creditorName: claim.creditorName } : {}),
      ...(claim.currency ? { currency: claim.currency } : {}),
      amountAnchor: claim.amountAnchor,
      ...(claim.amountLocal !== undefined ? { amountLocal: claim.amountLocal } : {}),
      remainingAnchor,
      ...(remainingLocal !== undefined ? { remainingLocal } : {}),
      forgivenAnchor,
      alreadyWrittenOff,
      accountingWriteOffAnchor,
    };
  });
  return {
    ok: true,
    plan: {
      planId: input.planId,
      startedTurn: input.turn,
      recoveryTurnsRequired: CORPORATE_WORKOUT_RULES.recoveryTurnsRequired,
      cleanTurns: 0,
      haircutPercent: Math.round(haircutPercent * 100) / 100,
      legalForgivenessAnchor,
      bankAccountingWriteOffAnchor,
      supplierClaimReductionAnchor,
      bankRebookedAnchor,
      totalRecoveredAnchor: 0,
      claims: planClaims,
    },
  };
}

/** Records actual cash recoveries when restructured claims shrink in native books. */
export function applyRecoveryObservations(
  plan: CorporateWorkoutPlan,
  observations: readonly CorporateRecoveryObservation[],
  turn: number
): { plan: CorporateWorkoutPlan; recoveredAnchor: number } {
  const observed = new Map(
    observations.map((row) => [row.claimId, nonNegative(row.remainingAnchor)])
  );
  let recoveredAnchor = 0;
  let lastRecoveryTurn = plan.lastRecoveryTurn;
  const claims = plan.claims.map((claim) => {
    const current = observed.get(claim.claimId);
    if (current === undefined || current >= claim.remainingAnchor) return claim;
    const recovered = claim.remainingAnchor - current;
    recoveredAnchor += recovered;
    lastRecoveryTurn = turn;
    const remainingLocal =
      claim.remainingLocal !== undefined && claim.remainingAnchor > 0
        ? claim.remainingLocal * (current / claim.remainingAnchor)
        : undefined;
    return {
      ...claim,
      remainingAnchor: current,
      ...(remainingLocal !== undefined ? { remainingLocal } : {}),
    };
  });
  return {
    plan: {
      ...plan,
      claims,
      totalRecoveredAnchor: plan.totalRecoveredAnchor + recoveredAnchor,
      ...(lastRecoveryTurn !== undefined ? { lastRecoveryTurn } : {}),
    },
    recoveredAnchor,
  };
}

export function bankLoanRestructureTerms(
  loan: { termTurns: number; ratePercent: number },
  remainingLocal: number
): { termTurns: number; ratePercent: number; status: "current" | "repaid" } {
  if (!(remainingLocal > 0)) {
    return { termTurns: loan.termTurns, ratePercent: loan.ratePercent, status: "repaid" };
  }
  return {
    termTurns:
      Math.max(1, Math.trunc(loan.termTurns)) + CORPORATE_WORKOUT_RULES.bankLoanTermExtensionTurns,
    ratePercent:
      Math.max(0, finite(loan.ratePercent)) * CORPORATE_WORKOUT_RULES.bankLoanRateReliefFactor,
    status: "current",
  };
}

/** Blocks that remain after supplier payables and bank loans are cleared in liquidation. */
export function dissolveClaimBlockForLiquidation(
  corporation: Pick<
    Corporation,
    | "bankCharter"
    | "bankTreasuryEscrows"
    | "bankSovereignEscrows"
    | "producerPayables"
    | "operatingCashArrearsByCurrency"
    | "federalTaxArrearsAnchorByCountry"
    | "pendingCompensationRecoveries"
    | "pendingOperatingCash"
  >
): string | null {
  const positive = (value: number | undefined) =>
    value !== undefined && (!Number.isFinite(value) || value > 0);
  if (
    corporation.bankCharter ||
    Object.keys(corporation.bankTreasuryEscrows ?? {}).length ||
    Object.keys(corporation.bankSovereignEscrows ?? {}).length
  )
    return "Resolve banking operations and escrows before liquidating this corporation.";
  if (corporation.producerPayables?.claims.some((claim) => positive(claim.amount)))
    return "Supplier payables must be restructured or paid before liquidation.";
  if (Object.values(corporation.operatingCashArrearsByCurrency ?? {}).some(positive))
    return "Settle operating arrears before liquidating this corporation.";
  if (Object.values(corporation.federalTaxArrearsAnchorByCountry ?? {}).some(positive))
    return "Settle tax arrears before liquidating this corporation.";
  if (Object.keys(corporation.pendingCompensationRecoveries ?? {}).length)
    return "Finish compensation settlements before liquidating this corporation.";
  if (positive(corporation.pendingOperatingCash))
    return "Finish the pending operating settlement before liquidating this corporation.";
  return null;
}

export function liquidationDistribution(
  poolAnchor: number,
  claims: readonly { key: string; amountAnchor: number }[]
): Map<string, { paidAnchor: number; forgivenAnchor: number }> {
  const total = claims.reduce((sum, claim) => sum + Math.max(0, finite(claim.amountAnchor)), 0);
  const pool = clamp(nonNegative(poolAnchor), 0, total);
  const paid = allocateExact(
    pool,
    claims.map((claim) => Math.max(0, finite(claim.amountAnchor)))
  );
  const out = new Map<string, { paidAnchor: number; forgivenAnchor: number }>();
  claims.forEach((claim, index) => {
    const amount = Math.max(0, finite(claim.amountAnchor));
    const paidAnchor = Math.min(amount, paid[index] ?? 0);
    out.set(claim.key, { paidAnchor, forgivenAnchor: Math.max(0, amount - paidAnchor) });
  });
  return out;
}
