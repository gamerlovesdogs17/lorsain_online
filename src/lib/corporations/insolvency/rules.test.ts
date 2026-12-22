import { describe, expect, it } from "vitest";
import {
  applyRecoveryObservations,
  assessCorporateDistress,
  bankLoanRestructureTerms,
  buildCorporateRestructurePlan,
  CORPORATE_WORKOUT_RULES,
  liquidationDistribution,
} from "./rules";

const baseInput = {
  liquidCapitalLocal: 1000,
  localPerAnchor: 1,
  payablesAnchor: 0,
  operatingArrearsAnchor: 0,
  taxArrearsAnchor: 0,
  bankLoansAnchor: 0,
  bondDebtAnchor: 0,
  assetBookAnchor: 10_000,
  annualEarningsAnchor: 1000,
  hasDefaultedLoan: false,
  hasDefaultedBond: false,
  hasStuckPayables: false,
  ownerKind: "npp" as const,
};

describe("corporate distress assessment", () => {
  it("keeps a solvent company performing", () => {
    const result = assessCorporateDistress({ ...baseInput, turn: 10 });
    expect(result.stage).toBe("performing");
    expect(result.shouldAutoRestructure).toBe(false);
    expect(result.netWorthAnchor).toBe(11_000);
  });

  it("moves through delinquent to impaired on sustained missed obligations", () => {
    let prior = undefined as ReturnType<typeof assessCorporateDistress> | undefined;
    let state = undefined as
      import("@/lib/db/types/corporateWorkout").CorporateWorkoutState | undefined;
    for (let turn = 1; turn <= CORPORATE_WORKOUT_RULES.impairmentGraceTurns; turn += 1) {
      const assessment = assessCorporateDistress({
        ...baseInput,
        liquidCapitalLocal: -100,
        annualEarningsAnchor: 0,
        ownerKind: "player",
        turn,
        prior: state,
      });
      prior = assessment;
      state = {
        stage: assessment.stage,
        sinceTurn: assessment.sinceTurn,
        lastReviewedTurn: turn,
        distressTurns: assessment.distressTurns,
        restructuringCount: 0,
        cleanTurns: 0,
        cumulativeLegalForgivenessAnchor: 0,
        cumulativeAccountingWriteOffAnchor: 0,
        cumulativeRecoveredAnchor: 0,
        history: [],
      };
    }
    expect(prior?.stage).toBe("impaired");
    expect(prior?.distressTurns).toBe(CORPORATE_WORKOUT_RULES.impairmentGraceTurns);
    expect(prior?.canPlayerRestructure).toBe(true);
    expect(prior?.shouldAutoRestructure).toBe(false);
  });

  it("marks deep insolvency as liquidating and allows NPC automatic action", () => {
    const result = assessCorporateDistress({
      ...baseInput,
      liquidCapitalLocal: -5000,
      payablesAnchor: 20_000,
      assetBookAnchor: 1000,
      annualEarningsAnchor: 0,
      turn: 3,
    });
    expect(result.netWorthAnchor).toBeLessThan(-500);
    expect(result.stage).toBe("liquidating");
    expect(result.shouldAutoLiquidate).toBe(true);
  });

  it("recovers after the required clean turns under a plan", () => {
    const plan = buildCorporateRestructurePlan({
      claims: [{ kind: "supplier", claimId: "s1", creditorId: "c1", amountAnchor: 1000 }],
      cashAnchor: -100,
      assetBookAnchor: 0,
      netWorthAnchor: -600,
      annualEarningsAnchor: 0,
      priorRestructuringCount: 0,
      turn: 1,
      planId: "p1",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const prior = {
      stage: "restructuring" as const,
      sinceTurn: 1,
      lastReviewedTurn: 1,
      distressTurns: 6,
      restructuringCount: 1,
      cleanTurns: CORPORATE_WORKOUT_RULES.recoveryTurnsRequired - 1,
      cumulativeLegalForgivenessAnchor: 0,
      cumulativeAccountingWriteOffAnchor: 0,
      cumulativeRecoveredAnchor: 0,
      plan: plan.plan,
      history: [],
    };
    const result = assessCorporateDistress({
      ...baseInput,
      liquidCapitalLocal: 50,
      payablesAnchor: 100,
      turn: 2,
      prior,
    });
    expect(result.stage).toBe("performing");
    expect(result.recovered).toBe(true);
    expect(result.cleanTurns).toBe(0);
  });
});

describe("restructuring plan arithmetic", () => {
  it("forgives pro rata, separates bank write-off from prior write-off and conserves claims", () => {
    const built = buildCorporateRestructurePlan({
      claims: [
        { kind: "supplier", claimId: "s1", creditorId: "supplier", amountAnchor: 600 },
        {
          kind: "bank",
          claimId: "l1",
          creditorId: "bank",
          amountAnchor: 250,
          amountLocal: 250,
          alreadyWrittenOff: false,
        },
        {
          kind: "bank",
          claimId: "l2",
          creditorId: "bank",
          amountAnchor: 150,
          amountLocal: 150,
          alreadyWrittenOff: true,
        },
      ],
      cashAnchor: 0,
      assetBookAnchor: 0,
      netWorthAnchor: -500,
      annualEarningsAnchor: 0,
      priorRestructuringCount: 0,
      turn: 7,
      planId: "plan-7",
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const { plan } = built;
    expect(plan.claims).toHaveLength(3);
    expect(plan.legalForgivenessAnchor).toBeGreaterThan(0);
    expect(
      plan.claims.reduce((sum, claim) => sum + claim.remainingAnchor, 0) +
        plan.legalForgivenessAnchor
    ).toBeCloseTo(1000, 8);
    const bank1 = plan.claims.find((claim) => claim.claimId === "l1")!;
    const bank2 = plan.claims.find((claim) => claim.claimId === "l2")!;
    const supplier = plan.claims.find((claim) => claim.claimId === "s1")!;
    expect(bank1.accountingWriteOffAnchor).toBeCloseTo(bank1.forgivenAnchor, 8);
    expect(bank2.accountingWriteOffAnchor).toBe(0);
    expect(plan.bankAccountingWriteOffAnchor).toBeCloseTo(bank1.forgivenAnchor, 8);
    expect(plan.supplierClaimReductionAnchor).toBeCloseTo(supplier.forgivenAnchor, 8);
    expect(plan.bankRebookedAnchor).toBeCloseTo(bank2.remainingAnchor, 8);
    expect(plan.haircutPercent).toBeGreaterThanOrEqual(
      CORPORATE_WORKOUT_RULES.minimumHaircutPercent
    );
    expect(plan.haircutPercent).toBeLessThanOrEqual(CORPORATE_WORKOUT_RULES.maximumHaircutPercent);
  });

  it("refuses a plan with no restructurable claims", () => {
    const built = buildCorporateRestructurePlan({
      claims: [],
      cashAnchor: 0,
      assetBookAnchor: 0,
      netWorthAnchor: -500,
      annualEarningsAnchor: 0,
      priorRestructuringCount: 0,
      turn: 1,
      planId: "empty",
    });
    expect(built).toEqual({
      ok: false,
      reason: "There are no supplier or bank claims to restructure.",
    });
  });

  it("records recoveries only from actual claim reductions and keeps local amounts proportional", () => {
    const built = buildCorporateRestructurePlan({
      claims: [
        {
          kind: "bank",
          claimId: "loan",
          creditorId: "bank",
          currency: "USD",
          amountAnchor: 100,
          amountLocal: 110,
        },
      ],
      cashAnchor: 0,
      assetBookAnchor: 0,
      netWorthAnchor: -100,
      annualEarningsAnchor: 0,
      priorRestructuringCount: 0,
      turn: 1,
      planId: "p",
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const remaining = built.plan.claims[0].remainingAnchor;
    const result = applyRecoveryObservations(
      built.plan,
      [{ claimId: "loan", remainingAnchor: remaining - 25 }],
      4
    );
    expect(result.recoveredAnchor).toBeCloseTo(25, 8);
    expect(result.plan.totalRecoveredAnchor).toBeCloseTo(25, 8);
    expect(result.plan.lastRecoveryTurn).toBe(4);
    const claimAfter = result.plan.claims[0];
    expect(claimAfter.remainingLocal).toBeCloseTo(
      (claimAfter.remainingAnchor / claimAfter.amountAnchor) * 110,
      6
    );
    const unchanged = applyRecoveryObservations(result.plan, [], 5);
    expect(unchanged.recoveredAnchor).toBe(0);
  });

  it("extends bank loan terms and lowers the rate for a restructured balance", () => {
    expect(bankLoanRestructureTerms({ termTurns: 48, ratePercent: 10 }, 500)).toEqual({
      termTurns: 72,
      ratePercent: 8,
      status: "current",
    });
    expect(bankLoanRestructureTerms({ termTurns: 48, ratePercent: 10 }, 0).status).toBe("repaid");
  });

  it("distributes a liquidation pool pro rata and records the unpaid balance", () => {
    const distribution = liquidationDistribution(250, [
      { key: "supplier:a", amountAnchor: 600 },
      { key: "bank:b", amountAnchor: 400 },
    ]);
    expect(distribution.get("supplier:a")).toEqual({ paidAnchor: 150, forgivenAnchor: 450 });
    expect(distribution.get("bank:b")).toEqual({ paidAnchor: 100, forgivenAnchor: 300 });
    const totalPaid = [...distribution.values()].reduce((sum, row) => sum + row.paidAnchor, 0);
    const totalForgiven = [...distribution.values()].reduce(
      (sum, row) => sum + row.forgivenAnchor,
      0
    );
    expect(totalPaid).toBeCloseTo(250, 8);
    expect(totalPaid + totalForgiven).toBeCloseTo(1000, 8);
  });
});
