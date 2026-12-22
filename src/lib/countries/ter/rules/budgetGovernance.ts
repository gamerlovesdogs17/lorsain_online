import {
  TERENA_PRIMARY_APPROPRIATIONS,
  terenaAnnualPurposeLimit,
  type TerenaCashLaw,
  type TerenaSpendingPurpose,
} from "./fiscalAuthority";

export const TERENA_SPENDING_PURPOSES = Object.keys(
  TERENA_PRIMARY_APPROPRIATIONS
) as TerenaSpendingPurpose[];

export const TERENA_PURPOSE_LABELS: Readonly<Record<TerenaSpendingPurpose, string>> = {
  healthcare: "Healthcare",
  education: "Education",
  socialSecurity: "Social security",
  defense: "Defense",
  infrastructure: "Infrastructure",
  administration: "Administration",
  other: "Other services",
};

export type TerenaBudgetMeasureKind = "budget" | "supplementary" | "amendment" | "reduction";

export interface TerenaProcurementCounterparty {
  kind: "background" | "publicBuyer";
  accountId?: string;
  name: string;
}

export interface TerenaProcurementOrder {
  orderId: string;
  periodStart: number;
  purpose: TerenaSpendingPurpose;
  title: string;
  amount: number;
  counterparty: TerenaProcurementCounterparty;
  status: "committed" | "outstanding" | "paid" | "cancelled";
  authorizedByCharacterId: string;
  authorizedByName: string;
  authorizedPositionId: string;
  authorizedTurn: number;
  paymentOperationId: string;
  obligationId: string;
  createdAt: string;
  accruedTurn?: number;
  paidTurn?: number;
}

export interface TerenaBudgetLineChange {
  purpose: TerenaSpendingPurpose;
  percent: number;
}

export interface TerenaBudgetObligationLike {
  turn: number;
  periodStart: number;
  amount: number;
  status: string;
  shortfall?: number;
  source?: string;
  purpose?: TerenaSpendingPurpose;
  obligationId?: string;
  settledTurn?: number;
  purposes?: Partial<Record<TerenaSpendingPurpose, number>>;
}

export interface TerenaPurposeBudgetRow {
  purpose: TerenaSpendingPurpose;
  label: string;
  annualCeiling: number;
  percent: number;
  appropriated: number;
  committed: number;
  accrued: number;
  paid: number;
  outstanding: number;
  available: number;
  overcommitted: boolean;
  floorPercent: number;
}

export interface TerenaBudgetSummary {
  rows: TerenaPurposeBudgetRow[];
  totals: {
    annualCeiling: number;
    appropriated: number;
    committed: number;
    accrued: number;
    paid: number;
    outstanding: number;
    available: number;
    overcommitted: boolean;
  };
}

export interface TerenaBudgetSnapshot {
  periodStart: number;
  law: TerenaCashLaw | undefined;
  spentByPurpose: Partial<Record<TerenaSpendingPurpose, number>>;
  obligations: readonly TerenaBudgetObligationLike[];
  procurements: readonly TerenaProcurementOrder[];
}

export function isTerenaSpendingPurpose(value: string): value is TerenaSpendingPurpose {
  return Object.hasOwn(TERENA_PRIMARY_APPROPRIATIONS, value);
}

export function terenaPurposePercent(
  law: TerenaCashLaw | undefined,
  purpose: TerenaSpendingPurpose
): number {
  if (!law) return 0;
  const line = law.lines.find((row) => row.programId === purpose);
  return line ? line.percent : 100;
}

function finiteNonNegative(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

function allocateByWeight(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((acc, value) => acc + Math.max(0, value), 0);
  if (!(total > 0)) return weights.map(() => 0);
  if (!(sum > 0)) return weights.map((_, index) => (index === 0 ? total : 0));
  const out = weights.map((weight) => (total * Math.max(0, weight)) / sum);
  const residual = total - out.reduce((acc, value) => acc + value, 0);
  let target = 0;
  for (let index = 1; index < weights.length; index += 1) {
    if (weights[index] > weights[target]) target = index;
  }
  out[target] += residual;
  return out;
}

/** Splits an obligation across purposes so the visible purpose rows add up to the recorded amount. */
export function terenaObligationByPurpose(
  obligation: TerenaBudgetObligationLike
): Record<TerenaSpendingPurpose, number> {
  const empty = Object.fromEntries(
    TERENA_SPENDING_PURPOSES.map((purpose) => [purpose, 0])
  ) as Record<TerenaSpendingPurpose, number>;
  if (!(obligation.amount > 0)) return empty;
  const explicit = TERENA_SPENDING_PURPOSES.map((purpose) =>
    finiteNonNegative(obligation.purposes?.[purpose])
  );
  if (explicit.reduce((sum, value) => sum + value, 0) > 0) {
    const amounts = allocateByWeight(obligation.amount, explicit);
    TERENA_SPENDING_PURPOSES.forEach((purpose, index) => {
      empty[purpose] = amounts[index];
    });
    return empty;
  }
  if (obligation.purpose && isTerenaSpendingPurpose(obligation.purpose)) {
    empty[obligation.purpose] = obligation.amount;
    return empty;
  }
  const weights = TERENA_SPENDING_PURPOSES.map(
    (purpose) => TERENA_PRIMARY_APPROPRIATIONS[purpose].annual
  );
  const amounts = allocateByWeight(obligation.amount, weights);
  TERENA_SPENDING_PURPOSES.forEach((purpose, index) => {
    empty[purpose] = amounts[index];
  });
  return empty;
}

export function summarizeTerenaBudget(snapshot: TerenaBudgetSnapshot): TerenaBudgetSummary {
  const paidByPurpose = Object.fromEntries(
    TERENA_SPENDING_PURPOSES.map((purpose) => [
      purpose,
      finiteNonNegative(snapshot.spentByPurpose[purpose]),
    ])
  ) as Record<TerenaSpendingPurpose, number>;
  const outstandingByPurpose = Object.fromEntries(
    TERENA_SPENDING_PURPOSES.map((purpose) => [purpose, 0])
  ) as Record<TerenaSpendingPurpose, number>;
  for (const obligation of snapshot.obligations) {
    if (obligation.status !== "outstanding" || obligation.periodStart !== snapshot.periodStart)
      continue;
    const split = terenaObligationByPurpose(obligation);
    for (const purpose of TERENA_SPENDING_PURPOSES) outstandingByPurpose[purpose] += split[purpose];
  }
  const committedByPurpose = Object.fromEntries(
    TERENA_SPENDING_PURPOSES.map((purpose) => [purpose, 0])
  ) as Record<TerenaSpendingPurpose, number>;
  for (const order of snapshot.procurements) {
    if (order.status !== "committed" || order.periodStart !== snapshot.periodStart) continue;
    committedByPurpose[order.purpose] += order.amount;
  }
  const rows = TERENA_SPENDING_PURPOSES.map((purpose): TerenaPurposeBudgetRow => {
    const annualCeiling = TERENA_PRIMARY_APPROPRIATIONS[purpose].annual;
    const percent = terenaPurposePercent(snapshot.law, purpose);
    const appropriated = snapshot.law ? terenaAnnualPurposeLimit(snapshot.law, purpose) : 0;
    const paid = paidByPurpose[purpose];
    const outstanding = outstandingByPurpose[purpose];
    const committed = committedByPurpose[purpose];
    const accrued = paid + outstanding;
    const rawAvailable = appropriated - accrued - committed;
    const floorPercent = Math.min(
      100,
      Math.max(0, Math.ceil(((accrued + committed) / annualCeiling) * 100 - 1e-9))
    );
    return {
      purpose,
      label: TERENA_PURPOSE_LABELS[purpose],
      annualCeiling,
      percent,
      appropriated,
      committed,
      accrued,
      paid,
      outstanding,
      available: Math.max(0, rawAvailable),
      overcommitted: accrued + committed > appropriated + 0.01,
      floorPercent,
    };
  });
  const totals = rows.reduce(
    (acc, row) => ({
      annualCeiling: acc.annualCeiling + row.annualCeiling,
      appropriated: acc.appropriated + row.appropriated,
      committed: acc.committed + row.committed,
      accrued: acc.accrued + row.accrued,
      paid: acc.paid + row.paid,
      outstanding: acc.outstanding + row.outstanding,
      available: acc.available + row.available,
      overcommitted: acc.overcommitted || row.overcommitted,
    }),
    {
      annualCeiling: 0,
      appropriated: 0,
      committed: 0,
      accrued: 0,
      paid: 0,
      outstanding: 0,
      available: 0,
      overcommitted: false,
    }
  );
  return { rows, totals };
}

export function terenaBudgetMeasureProblem(input: {
  kind: TerenaBudgetMeasureKind;
  periodStart: number;
  lines: readonly TerenaBudgetLineChange[];
  currentPeriodStart: number;
  nextPeriodStart: number;
  currentLaw: TerenaCashLaw | undefined;
  floorPercentByPurpose: Partial<Record<TerenaSpendingPurpose, number>>;
}): string | null {
  if (
    !["budget", "supplementary", "amendment", "reduction"].includes(input.kind) ||
    !Number.isSafeInteger(input.periodStart)
  )
    return "Choose a valid budget action and fiscal period.";
  if (input.kind === "budget") {
    if (input.periodStart !== input.nextPeriodStart)
      return "A budget proposal must cover the next fiscal period.";
  } else {
    if (!input.currentLaw) return "An enacted appropriation is required for this action.";
    if (input.periodStart !== input.currentPeriodStart)
      return "This action applies to the current fiscal period only.";
  }
  if (!input.lines.length) return "Choose at least one purpose to change.";
  const seen = new Set<TerenaSpendingPurpose>();
  for (const line of input.lines) {
    if (!isTerenaSpendingPurpose(line.purpose)) return "Choose a valid spending purpose.";
    if (seen.has(line.purpose)) return "Each purpose can appear only once.";
    seen.add(line.purpose);
    if (!Number.isInteger(line.percent) || line.percent < 0 || line.percent > 100)
      return "Spending limits must be whole percentages from 0 to 100.";
    if (input.kind !== "budget") {
      const current = input.currentLaw ? terenaPurposePercent(input.currentLaw, line.purpose) : 0;
      if (input.kind === "supplementary" && line.percent <= current)
        return `Additional appropriations must raise the limit for ${TERENA_PURPOSE_LABELS[line.purpose]}.`;
      if (input.kind === "reduction" && line.percent >= current)
        return `Expenditure reductions must lower the limit for ${TERENA_PURPOSE_LABELS[line.purpose]}.`;
      if (input.kind === "amendment" && line.percent === current)
        return `An amendment must change the limit for ${TERENA_PURPOSE_LABELS[line.purpose]}.`;
      const floor = input.floorPercentByPurpose[line.purpose] ?? 0;
      if (line.percent < floor)
        return `This limit would fall below spending already paid, accrued or committed for ${TERENA_PURPOSE_LABELS[line.purpose]}.`;
    }
  }
  return null;
}

export function terenaProcurementFundingProblem(input: {
  amount: number;
  purpose: TerenaSpendingPurpose;
  law: TerenaCashLaw | undefined;
  summary: TerenaBudgetSummary;
}): string | null {
  if (!input.law) return "An enacted appropriation is required before procurement.";
  if (
    typeof input.amount !== "number" ||
    !Number.isFinite(input.amount) ||
    input.amount <= 0 ||
    Math.round(input.amount * 100) / 100 !== input.amount
  )
    return "Enter a positive procurement amount with at most two decimal places.";
  if (!isTerenaSpendingPurpose(input.purpose)) return "Choose a valid spending purpose.";
  const row = input.summary.rows.find((entry) => entry.purpose === input.purpose);
  if (!row) return "This purpose is missing from the current budget.";
  if (row.available + 0.01 < input.amount)
    return "The enacted appropriation does not have enough available authority for this procurement.";
  return null;
}

export function terenaBudgetMeasureTitle(
  kind: TerenaBudgetMeasureKind,
  lines: readonly TerenaBudgetLineChange[]
): string {
  const names = lines.map((line) => TERENA_PURPOSE_LABELS[line.purpose]).join(", ");
  const prefix =
    kind === "budget"
      ? "Budget proposal"
      : kind === "supplementary"
        ? "Additional appropriation"
        : kind === "reduction"
          ? "Expenditure reduction"
          : "Budget amendment";
  return `${prefix}: ${names}`.slice(0, 120);
}

export function terenaBudgetMeasureSummary(
  kind: TerenaBudgetMeasureKind,
  periodStart: number,
  lines: readonly TerenaBudgetLineChange[]
): string {
  const changes = lines
    .map((line) => `${TERENA_PURPOSE_LABELS[line.purpose]} at ${line.percent} percent`)
    .join(", ");
  if (kind === "budget")
    return `Sets the annual limit for ${changes} for the fiscal period beginning at turn ${periodStart}.`;
  if (kind === "supplementary")
    return `Raises the annual limit for ${changes} for the current fiscal period.`;
  if (kind === "reduction")
    return `Lowers the annual limit for ${changes} for the current fiscal period.`;
  return `Changes the annual limit for ${changes} for the current fiscal period.`;
}
