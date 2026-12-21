import type { BankingTransition } from "@/lib/banking/rules/boundary";
import {
  TERENA_PRIMARY_APPROPRIATIONS,
  terenaCashLawProblem,
  terenaFiscalPayment,
  terenaAnnualPurposeLimit,
  type TerenaSpendingPurpose,
} from "./fiscalAuthority";
import type { TerenaFiscalAdvanceContext } from "./fiscalAdvances";

export type TerenaRecurringPrimaryInput = TerenaFiscalAdvanceContext & {
  annualByPurpose: Readonly<Record<string, number>>;
  primaryAnnual: number;
  returnedInTurn: Readonly<Partial<Record<TerenaSpendingPurpose, number>>>;
  /** Market advance rows refused for cash this turn; already recorded as unpaid. */
  refusedInTurn?: Readonly<Partial<Record<TerenaSpendingPurpose, number>>>;
};

export interface TerenaRecurringPrimaryRow {
  purpose: TerenaSpendingPurpose;
  scheduled: number;
  alreadySettled: number;
  returned: number;
  refused: number;
  background: number;
}

export type TerenaRecurringPrimaryOutcome =
  | { status: "funded"; transition: BankingTransition }
  | {
      status: "unfunded";
      amount: number;
      treasuryCash: number;
      shortfall: number;
      rows: TerenaRecurringPrimaryRow[];
      totalPrimaryLocal: number;
      unusedPublicAdvanceLocal: number;
    };

function scheduleRecurringPrimary(input: TerenaRecurringPrimaryInput) {
  const problem = terenaCashLawProblem(input.law, input.turn);
  if (problem) throw new Error(problem);
  const purposes = Object.keys(TERENA_PRIMARY_APPROPRIATIONS) as TerenaSpendingPurpose[];
  const knownAnnual = purposes.reduce(
    (sum, purpose) => sum + (input.annualByPurpose[purpose] ?? 0),
    0
  );
  if (
    !Number.isFinite(input.primaryAnnual) ||
    input.primaryAnnual < 0 ||
    !Number.isFinite(knownAnnual) ||
    Math.abs(knownAnnual - input.primaryAnnual) >
      Number.EPSILON * 64 * Math.max(1, input.primaryAnnual)
  )
    throw new Error(
      "Recurring primary purposes do not reconcile with the native expenditure budget"
    );
  const rows: TerenaRecurringPrimaryRow[] = purposes.map((purpose) => {
    const annual = input.annualByPurpose[purpose] ?? 0;
    const alreadySettled = input.spentInTurn[purpose] ?? 0;
    const returned = input.returnedInTurn[purpose] ?? 0;
    const refused = input.refusedInTurn?.[purpose] ?? 0;
    if (
      !Number.isFinite(annual) ||
      annual < 0 ||
      !Number.isFinite(alreadySettled) ||
      alreadySettled < 0 ||
      !Number.isFinite(returned) ||
      returned < 0 ||
      !Number.isFinite(refused) ||
      refused < 0
    )
      throw new Error("Invalid native primary spending schedule or consumption");
    const limit = terenaAnnualPurposeLimit(input.law!, purpose);
    if (
      (input.spentInPeriod[purpose] ?? 0) > limit ||
      (input.law!.kind === "continuation" && alreadySettled > limit / 48)
    )
      throw new Error("Previously settled expenditure exceeds enacted authority");
    const scheduled = annual / 48;
    const remaining = Math.max(0, scheduled - alreadySettled - returned);
    const tolerance = Number.EPSILON * 64 * Math.max(1, scheduled);
    if (refused > remaining + tolerance)
      throw new Error("Refused market advance exceeds its scheduled primary purpose");
    return {
      purpose,
      scheduled,
      alreadySettled,
      returned,
      refused,
      background: Math.max(0, remaining - refused),
    };
  });
  return {
    rows,
    amount: rows.reduce((sum, row) => sum + row.background, 0),
    totalPrimaryLocal: rows.reduce(
      (sum, row) => sum + row.alreadySettled + row.refused + row.background,
      0
    ),
    unusedPublicAdvanceLocal: rows.reduce((sum, row) => sum + row.returned, 0),
  };
}

/** Strict payment rule: insufficient treasury cash refuses the recurring transition. */
export function terenaRecurringPrimary(input: TerenaRecurringPrimaryInput): BankingTransition {
  const outcome = terenaRecurringPrimaryOutcome(input);
  if (outcome.status === "unfunded")
    throw new Error("Insufficient funding or invalid recurring primary context");
  return outcome.transition;
}

/** Distinguish an adverse treasury shortfall from invalid authority or schedule context. */
export function terenaRecurringPrimaryOutcome(
  input: TerenaRecurringPrimaryInput
): TerenaRecurringPrimaryOutcome {
  const schedule = scheduleRecurringPrimary(input);
  const { rows, amount, totalPrimaryLocal, unusedPublicAdvanceLocal } = schedule;
  if (
    !Number.isFinite(input.treasuryCash) ||
    input.treasuryCash < 0 ||
    !Number.isSafeInteger(input.supplyRevision) ||
    input.supplyRevision < 0 ||
    !input.worldEpoch ||
    !Number.isFinite(input.localPerAnchor) ||
    input.localPerAnchor <= 0
  )
    throw new Error("Invalid recurring primary context");
  if (input.treasuryCash < amount)
    return {
      status: "unfunded",
      amount,
      treasuryCash: input.treasuryCash,
      shortfall: amount - input.treasuryCash,
      rows,
      totalPrimaryLocal,
      unusedPublicAdvanceLocal,
    };
  const plans = rows
    .filter((row) => row.background > 0)
    .map((row) => {
      const result = terenaFiscalPayment({
        ...input,
        purpose: row.purpose,
        amount: row.background,
        operationId: `recurring-primary:${input.turn}`,
        positionId: TERENA_PRIMARY_APPROPRIATIONS[row.purpose].ministries[0],
        spentInPeriod: input.spentInPeriod[row.purpose] ?? 0,
        spentInTurn: row.alreadySettled,
        essential: true,
        newProject: false,
        recipient: { kind: "background" },
      });
      if (!result.ok) throw new Error(result.reason);
      return result.transition;
    });
  const template = plans[0];
  return {
    status: "funded",
    transition: {
      key: `terena-recurring-primary:${input.worldEpoch}:${input.turn}`,
      kind: "terena_recurring_primary",
      turn: input.turn,
      currency: "TRN",
      event: {
        kind: "monetary.executed",
        command: "terena.recurringPrimary",
        subjectType: "country",
        subjectId: "TER",
        amount,
        meta: {
          billId: input.law!.billId,
          periodStart: input.law!.periodStart,
          purposesJson: JSON.stringify(rows),
          totalPrimaryLocal,
          unusedPublicAdvanceLocal,
        },
      },
      legs: template
        ? [
            {
              ...template.legs[0],
              amount,
              filter: Object.assign({}, ...plans.map((plan) => plan.legs[0].filter)),
              inc: Object.assign({}, ...plans.map((plan) => plan.legs[0].inc)),
            },
            { ...template.legs[1], amount },
          ]
        : [],
      projections: [],
    },
  };
}
