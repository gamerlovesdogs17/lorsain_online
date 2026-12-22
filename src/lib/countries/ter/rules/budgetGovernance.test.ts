import { describe, expect, it } from "vitest";
import {
  summarizeTerenaBudget,
  terenaBudgetMeasureProblem,
  terenaBudgetMeasureSummary,
  terenaBudgetMeasureTitle,
  terenaObligationByPurpose,
  terenaProcurementFundingProblem,
} from "./budgetGovernance";
import type { TerenaCashLaw } from "./fiscalAuthority";

const law: TerenaCashLaw = {
  policy: "TER-DEV-FISCAL-1",
  billId: "111111111111111111111111",
  kind: "annual",
  periodStart: 1,
  effectiveTurn: 1,
  through: 39,
  lines: [{ programId: "healthcare", percent: 90 }],
};

describe("Terena budget governance rules", () => {
  it("reconciles purpose rows and totals across paid, accrued, committed and available amounts", () => {
    const summary = summarizeTerenaBudget({
      periodStart: 1,
      law,
      spentByPurpose: { healthcare: 20, education: 5 },
      obligations: [
        { turn: 2, periodStart: 1, amount: 10, status: "outstanding" },
        {
          turn: 2,
          periodStart: 1,
          amount: 4,
          status: "outstanding",
          source: "procurement",
          purpose: "healthcare",
        },
        { turn: 1, periodStart: 1, amount: 99, status: "settled", purpose: "healthcare" },
      ],
      procurements: [
        {
          orderId: "a",
          periodStart: 1,
          purpose: "healthcare",
          title: "Supplies",
          amount: 3,
          counterparty: { kind: "background", name: "Background suppliers" },
          status: "committed",
          authorizedByCharacterId: "c",
          authorizedByName: "Minister",
          authorizedPositionId: "minister_of_health",
          authorizedTurn: 2,
          paymentOperationId: "procurement:a",
          obligationId: "procurement-obligation:a",
          createdAt: "2028-01-01T00:00:00.000Z",
        },
        {
          orderId: "b",
          periodStart: 1,
          purpose: "education",
          title: "Books",
          amount: 7,
          counterparty: { kind: "background", name: "Background suppliers" },
          status: "cancelled",
          authorizedByCharacterId: "c",
          authorizedByName: "Minister",
          authorizedPositionId: "minister_of_education",
          authorizedTurn: 2,
          paymentOperationId: "procurement:b",
          obligationId: "procurement-obligation:b",
          createdAt: "2028-01-01T00:00:00.000Z",
        },
      ],
    });
    const sum = (pick: (row: (typeof summary.rows)[number]) => number) =>
      summary.rows.reduce((acc, row) => acc + pick(row), 0);
    for (const key of [
      "appropriated",
      "committed",
      "accrued",
      "paid",
      "outstanding",
      "available",
    ] as const) {
      expect(sum((row) => row[key])).toBeCloseTo(summary.totals[key], 6);
    }
    expect(summary.totals.paid).toBeCloseTo(25, 6);
    expect(summary.totals.outstanding).toBeCloseTo(14, 6);
    expect(summary.totals.accrued).toBeCloseTo(39, 6);
    expect(summary.totals.committed).toBeCloseTo(3, 6);
    expect(summary.totals.appropriated).toBeCloseTo(1_114_560_000_000 - 226_800_000_000 * 0.1, 4);
    expect(summary.totals.available).toBeCloseTo(
      summary.totals.appropriated - summary.totals.accrued - summary.totals.committed,
      4
    );
    const healthcare = summary.rows.find((row) => row.purpose === "healthcare")!;
    const sharedHealthcare = (10 * 226_800_000_000) / 1_114_560_000_000;
    expect(healthcare.accrued).toBeCloseTo(24 + sharedHealthcare, 6);
    expect(healthcare.paid).toBeCloseTo(20, 6);
    expect(healthcare.outstanding).toBeCloseTo(4 + sharedHealthcare, 6);
    expect(healthcare.committed).toBeCloseTo(3, 6);
    expect(healthcare.floorPercent).toBe(1);
    expect(summary.totals.overcommitted).toBe(false);
  });

  it("allocates shared obligations across purposes without losing any amount", () => {
    const split = terenaObligationByPurpose({
      turn: 1,
      periodStart: 1,
      amount: 100,
      status: "outstanding",
      purposes: { healthcare: 1, education: 3 },
    });
    expect(split.healthcare + split.education).toBeCloseTo(100, 9);
    expect(split.education).toBeCloseTo(75, 9);
    const implicit = terenaObligationByPurpose({
      turn: 1,
      periodStart: 1,
      amount: 7,
      status: "outstanding",
    });
    expect(Object.values(implicit).reduce((acc, value) => acc + value, 0)).toBeCloseTo(7, 9);
  });

  it("allows only lawful budget, supplementary, amendment and reduction measures", () => {
    const base = {
      currentPeriodStart: 1,
      nextPeriodStart: 40,
      currentLaw: law,
      floorPercentByPurpose: { healthcare: 17, education: 4 },
    };
    expect(
      terenaBudgetMeasureProblem({
        ...base,
        kind: "budget",
        periodStart: 40,
        lines: [{ purpose: "healthcare", percent: 95 }],
      })
    ).toBeNull();
    expect(
      terenaBudgetMeasureProblem({
        ...base,
        kind: "budget",
        periodStart: 1,
        lines: [{ purpose: "healthcare", percent: 95 }],
      })
    ).toMatch(/next fiscal period/);
    expect(
      terenaBudgetMeasureProblem({
        ...base,
        kind: "supplementary",
        periodStart: 1,
        lines: [{ purpose: "healthcare", percent: 95 }],
      })
    ).toBeNull();
    expect(
      terenaBudgetMeasureProblem({
        ...base,
        kind: "supplementary",
        periodStart: 1,
        lines: [{ purpose: "healthcare", percent: 90 }],
      })
    ).toMatch(/raise the limit/);
    expect(
      terenaBudgetMeasureProblem({
        ...base,
        kind: "reduction",
        periodStart: 1,
        lines: [{ purpose: "healthcare", percent: 80 }],
      })
    ).toBeNull();
    expect(
      terenaBudgetMeasureProblem({
        ...base,
        kind: "reduction",
        periodStart: 1,
        lines: [{ purpose: "healthcare", percent: 10 }],
      })
    ).toMatch(/below spending already paid/);
    expect(
      terenaBudgetMeasureProblem({
        ...base,
        kind: "reduction",
        periodStart: 1,
        lines: [{ purpose: "healthcare", percent: 95 }],
      })
    ).toMatch(/lower the limit/);
    expect(
      terenaBudgetMeasureProblem({
        ...base,
        kind: "amendment",
        periodStart: 1,
        lines: [{ purpose: "healthcare", percent: 90 }],
      })
    ).toMatch(/change the limit/);
    expect(
      terenaBudgetMeasureProblem({
        ...base,
        kind: "amendment",
        periodStart: 1,
        lines: [{ purpose: "healthcare", percent: 50.5 }],
      })
    ).toMatch(/whole percentages/);
    expect(
      terenaBudgetMeasureProblem({
        ...base,
        currentLaw: undefined,
        kind: "amendment",
        periodStart: 1,
        lines: [{ purpose: "healthcare", percent: 80 }],
      })
    ).toMatch(/enacted appropriation/);
  });

  it("checks procurement against available authority and records clean copy", () => {
    const summary = summarizeTerenaBudget({
      periodStart: 1,
      law,
      spentByPurpose: { healthcare: 20 },
      obligations: [],
      procurements: [],
    });
    expect(
      terenaProcurementFundingProblem({ amount: 100, purpose: "healthcare", law, summary })
    ).toBeNull();
    expect(
      terenaProcurementFundingProblem({
        amount: summary.rows.find((row) => row.purpose === "healthcare")!.available + 1,
        purpose: "healthcare",
        law,
        summary,
      })
    ).toMatch(/enough available authority/);
    expect(
      terenaProcurementFundingProblem({ amount: 1.001, purpose: "healthcare", law, summary })
    ).toMatch(/two decimal places/);
    expect(
      terenaProcurementFundingProblem({ amount: 1, purpose: "healthcare", law: undefined, summary })
    ).toMatch(/enacted appropriation/);
    const title = terenaBudgetMeasureTitle("reduction", [{ purpose: "healthcare", percent: 80 }]);
    const copy = terenaBudgetMeasureSummary("reduction", 1, [
      { purpose: "healthcare", percent: 80 },
    ]);
    expect(title).toBe("Expenditure reduction: Healthcare");
    expect(copy).toContain("80 percent");
    expect(/[–—]/.test(title + copy)).toBe(false);
  });
});
