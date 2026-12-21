import { describe, expect, it } from "vitest";
import { terenaRecurringPrimary, terenaRecurringPrimaryOutcome } from "./recurringPrimary";
import {
  terenaOutstandingUnpaidObligations,
  terenaUnpaidObligation,
  terenaUnpaidPrimaryTransition,
} from "./fiscalDistress";
import { terenaAuthorizedCategories } from "./authorizedCategories";
import {
  TERENA_PRIMARY_APPROPRIATIONS,
  terenaCashActivationTurn,
  type TerenaCashLaw,
} from "./fiscalAuthority";

const law: TerenaCashLaw = {
  policy: "TER-DEV-FISCAL-1",
  billId: "111111111111111111111111",
  kind: "annual",
  periodStart: 1,
  effectiveTurn: 1,
  through: 39,
  lines: [],
};
const annualByPurpose = Object.fromEntries(
  Object.entries(TERENA_PRIMARY_APPROPRIATIONS).map(([key, value]) => [key, value.annual])
);
const context = {
  worldEpoch: "fixture",
  turn: 1,
  supplyRevision: 4,
  treasuryCash: 50_000_000_000,
  spentInPeriod: {},
  spentInTurn: {},
  localPerAnchor: 2,
  law,
  annualByPurpose,
  primaryAnnual: 1_114_560_000_000,
  returnedInTurn: {},
};

describe("net recurring primary expenditure", () => {
  it("keeps unfilled procurement cash and authority unspent instead of replacing it with background expenditure", () => {
    const result = terenaRecurringPrimary({
      ...context,
      spentInPeriod: { healthcare: 1000 },
      spentInTurn: { healthcare: 1000 },
      returnedInTurn: { healthcare: 2000 },
    });
    expect(result.event.amount).toBe(context.primaryAnnual / 48 - 3000);
    expect(result.event.meta?.totalPrimaryLocal).toBe(context.primaryAnnual / 48 - 2000);
    expect(result.event.meta?.unusedPublicAdvanceLocal).toBe(2000);
    expect(result.legs[0].inc?.["legislativeSupply.cashSpentByTurn.1.healthcare"]).toBe(
      226_800_000_000 / 48 - 3000
    );
  });
  it("activates mid-turn assent on the next complete turn without changing future fiscal dates", () => {
    expect(terenaCashActivationTurn(25, 25)).toBe(26);
    expect(terenaCashActivationTurn(40, 25)).toBe(40);
    expect(terenaCashActivationTurn(1)).toBe(1);
    expect(() => terenaCashActivationTurn(1, Number.NaN)).toThrow("clock");
  });
  it("settles the unmodeled remainder once instead of duplicating market and household spending", () => {
    const modeled = { healthcare: 1_000_000, socialSecurity: 2_000_000 };
    const plan = terenaRecurringPrimary({
      ...context,
      spentInTurn: modeled,
      spentInPeriod: modeled,
    });
    const expected = context.primaryAnnual / 48 - 3_000_000;
    expect(plan.legs.map((leg) => [leg.kind, leg.collection, leg.amount])).toEqual([
      ["debit", "federalBudget", expected],
      ["credit", "centralBanks", expected],
    ]);
    expect(plan.legs[0].inc?.["legislativeSupply.revision"]).toBe(1);
    expect(plan.event.meta?.totalPrimaryLocal).toBe(context.primaryAnnual / 48);
    const consumed = Object.entries(plan.legs[0].inc!).filter(([key]) =>
      key.startsWith("legislativeSupply.cashSpentByTurn.1.")
    );
    expect(consumed.reduce((sum, [, amount]) => sum + amount, 3_000_000)).toBe(
      context.primaryAnnual / 48
    );
  });
  it("preserves forecast rows while applying a lawful shared-purpose cut", () => {
    const amended = { ...law, lines: [{ programId: "healthcare", percent: 0 }] };
    const view = terenaAuthorizedCategories(annualByPurpose, amended, 1);
    expect(annualByPurpose.healthcare).toBe(226_800_000_000);
    expect(view.categories.healthcare).toBe(0);
    expect(
      view.rows.reduce((sum, row) => sum + row.authorizedAnnual + row.unavailableAnnual, 0)
    ).toBe(context.primaryAnnual);
    const plan = terenaRecurringPrimary({
      ...context,
      law: amended,
      annualByPurpose: view.categories,
      primaryAnnual: context.primaryAnnual - view.reductionAnnual,
    });
    expect(plan.event.amount).toBe((context.primaryAnnual - 226_800_000_000) / 48);
    expect(plan.legs[0].inc?.["legislativeSupply.cashSpentByTurn.1.healthcare"]).toBeUndefined();
  });
  it("records an adverse treasury shortfall without moving money or creating a partial payment", () => {
    const outcome = terenaRecurringPrimaryOutcome({ ...context, treasuryCash: 1 });
    if (outcome.status !== "unfunded") throw new Error("Expected a treasury shortfall");
    expect(outcome.amount).toBe(context.primaryAnnual / 48);
    expect(outcome.treasuryCash).toBe(1);
    expect(outcome.shortfall).toBe(outcome.amount - 1);
    const obligation = terenaUnpaidObligation({
      turn: 1,
      law,
      amount: outcome.amount,
      treasuryCash: outcome.treasuryCash,
    });
    expect(terenaOutstandingUnpaidObligations([obligation])).toBe(outcome.amount);
    const transition = terenaUnpaidPrimaryTransition({
      worldEpoch: "fixture",
      turn: 1,
      law,
      obligation,
      rows: outcome.rows,
      totalPrimaryLocal: outcome.totalPrimaryLocal,
      unusedPublicAdvanceLocal: outcome.unusedPublicAdvanceLocal,
    });
    expect(transition.legs).toEqual([]);
    expect(transition.event.amount).toBe(0);
    expect(transition.event.meta?.unpaidPrimaryLocal).toBe(outcome.amount);
    expect(transition.event.meta?.primaryShortfallLocal).toBe(outcome.shortfall);
    expect(transition.key).toBe("terena-recurring-primary:fixture:1");
  });
  it("nets a refused market advance out of the recurring obligation without double-counting", () => {
    const refused = { healthcare: 1_000_000, socialSecurity: 2_000_000 };
    const scheduled = context.primaryAnnual / 48;
    const funded = terenaRecurringPrimaryOutcome({ ...context, refusedInTurn: refused });
    if (funded.status !== "funded") throw new Error("Expected funded primary");
    expect(funded.transition.event.amount).toBe(scheduled - 3_000_000);
    expect(funded.transition.event.meta?.totalPrimaryLocal).toBe(scheduled);
    const unfunded = terenaRecurringPrimaryOutcome({
      ...context,
      treasuryCash: 1,
      refusedInTurn: refused,
    });
    if (unfunded.status !== "unfunded") throw new Error("Expected a treasury shortfall");
    expect(unfunded.amount).toBe(scheduled - 3_000_000);
    expect(unfunded.totalPrimaryLocal).toBe(scheduled);
    const healthcare = unfunded.rows.find((row) => row.purpose === "healthcare");
    expect(healthcare?.refused).toBe(1_000_000);
    expect(() =>
      terenaRecurringPrimaryOutcome({
        ...context,
        refusedInTurn: { healthcare: TERENA_PRIMARY_APPROPRIATIONS.healthcare.annual },
      })
    ).toThrow("Refused market advance");
  });
  it("refuses missing funding, expired authority and unmapped primary spending", () => {
    expect(() => terenaRecurringPrimary({ ...context, treasuryCash: 1 })).toThrow(
      "Insufficient funding"
    );
    expect(() => terenaRecurringPrimary({ ...context, turn: 40 })).toThrow("not effective");
    expect(() =>
      terenaRecurringPrimary({ ...context, primaryAnnual: context.primaryAnnual + 100 })
    ).toThrow("reconcile");
  });
  it("continuing supply respects prior shared-purpose limits and the four-turn boundary", () => {
    const continuation: TerenaCashLaw = {
      ...law,
      kind: "continuation",
      originalBillId: law.billId,
      effectiveTurn: 40,
      through: 43,
    };
    expect(terenaRecurringPrimary({ ...context, law: continuation, turn: 43 }).event.amount).toBe(
      context.primaryAnnual / 48
    );
    expect(() => terenaRecurringPrimary({ ...context, law: continuation, turn: 44 })).toThrow(
      "not effective"
    );
    expect(() =>
      terenaRecurringPrimary({
        ...context,
        law: continuation,
        turn: 40,
        spentInTurn: { healthcare: 5_000_000_000 },
        spentInPeriod: { healthcare: 5_000_000_000 },
      })
    ).toThrow("exceeds enacted authority");
  });
});
