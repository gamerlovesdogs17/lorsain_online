import type { BankingTransition } from "@/lib/banking/rules/boundary";
import type { TerenaCashLaw } from "./fiscalAuthority";

/** Accounting record for an enacted obligation the Treasury could not pay. */
export interface TerenaUnpaidObligation {
  turn: number;
  billId: string;
  periodStart: number;
  amount: number;
  treasuryCash: number;
  shortfall: number;
  reason: "treasury_shortfall";
  status: "outstanding";
}

export interface TerenaUnpaidPrimaryScheduleRow {
  purpose: string;
  scheduled: number;
  alreadySettled: number;
  returned: number;
  background: number;
}

/** Keep the full refused obligation outstanding; do not pay a partial purpose or create cash. */
export function terenaUnpaidObligation(input: {
  turn: number;
  law: TerenaCashLaw;
  amount: number;
  treasuryCash: number;
}): TerenaUnpaidObligation {
  if (
    !Number.isSafeInteger(input.turn) ||
    input.turn < 1 ||
    !Number.isFinite(input.amount) ||
    input.amount <= 0 ||
    !Number.isFinite(input.treasuryCash) ||
    input.treasuryCash < 0 ||
    input.treasuryCash >= input.amount
  )
    throw new Error("Invalid unpaid primary obligation");
  return {
    turn: input.turn,
    billId: input.law.billId,
    periodStart: input.law.periodStart,
    amount: input.amount,
    treasuryCash: input.treasuryCash,
    shortfall: input.amount - input.treasuryCash,
    reason: "treasury_shortfall",
    status: "outstanding",
  };
}

export function terenaOutstandingUnpaidObligations(
  obligations: readonly TerenaUnpaidObligation[] | undefined
): number {
  return (obligations ?? []).reduce(
    (sum, row) => (row.status === "outstanding" ? sum + row.amount : sum),
    0
  );
}

/** Zero-leg receipt: it moves no money and adds the obligation to the native budget ledger. */
export function terenaUnpaidPrimaryTransition(input: {
  worldEpoch: string;
  turn: number;
  law: TerenaCashLaw;
  obligation: TerenaUnpaidObligation;
  rows: readonly TerenaUnpaidPrimaryScheduleRow[];
  totalPrimaryLocal: number;
  unusedPublicAdvanceLocal: number;
}): BankingTransition {
  if (
    !input.worldEpoch ||
    input.obligation.turn !== input.turn ||
    input.obligation.billId !== input.law.billId ||
    !input.obligation.amount ||
    input.obligation.amount <= 0
  )
    throw new Error("Invalid unpaid primary transition");
  return {
    key: `terena-recurring-primary:${input.worldEpoch}:${input.turn}`,
    kind: "terena_recurring_primary",
    turn: input.turn,
    currency: "TRN",
    legs: [],
    event: {
      kind: "monetary.executed",
      command: "terena.recurringPrimary.unfunded",
      subjectType: "country",
      subjectId: "TER",
      amount: 0,
      meta: {
        billId: input.law.billId,
        periodStart: input.law.periodStart,
        purposesJson: JSON.stringify(input.rows),
        totalPrimaryLocal: input.totalPrimaryLocal,
        unusedPublicAdvanceLocal: input.unusedPublicAdvanceLocal,
        unpaidPrimaryLocal: input.obligation.amount,
        treasuryCashLocal: input.obligation.treasuryCash,
        primaryShortfallLocal: input.obligation.shortfall,
      },
    },
    projections: [],
  };
}
