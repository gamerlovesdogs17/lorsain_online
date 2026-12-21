import { describe, expect, it } from "vitest";
import {
  activePaymentDistressForReport,
  adjustedInvestorConfidenceForPaymentDistress,
  assessSovereignPaymentDistress,
  buildPaymentDistressRecovery,
  paymentDistressCoversOverdueBonds,
  paymentDistressCreditRating,
  resolvePaymentDistressRecord,
} from "./paymentDistress";

describe("sovereign payment distress rules", () => {
  it("records unpaid principal with escrow as partial repayment and keeps interest separate", () => {
    const result = assessSovereignPaymentDistress({
      principal: [
        {
          bondId: "bond-1",
          dueTurn: 96,
          faceDueLocal: 10_800_000_000,
          escrowLocal: 70_758_000,
        },
      ],
      interest: [{ claimId: "coupon-1", dueTurn: 96, amountDueLocal: 1_500_000_000 }],
    });
    expect(result.status).toBe("default");
    expect(result.unpaidPrincipalLocal).toBe(10_729_242_000);
    expect(result.unpaidInterestLocal).toBe(1_500_000_000);
    expect(result.totalUnpaidLocal).toBe(12_229_242_000);
    expect(result.partialRepaymentLocal).toBe(70_758_000);
    expect(result.items).toHaveLength(2);
  });

  it("classifies unpaid interest without overdue principal as arrears, not default", () => {
    const result = assessSovereignPaymentDistress({
      principal: [{ bondId: "bond-1", dueTurn: 96, faceDueLocal: 1000, escrowLocal: 1000 }],
      interest: [{ claimId: "coupon-1", dueTurn: 96, amountDueLocal: 25 }],
    });
    expect(result.status).toBe("arrears");
    expect(result.unpaidPrincipalLocal).toBe(0);
    expect(result.unpaidInterestLocal).toBe(25);
    expect(result.partialRepaymentLocal).toBe(1000);
  });

  it("returns current when every due obligation is covered", () => {
    const result = assessSovereignPaymentDistress({
      principal: [{ bondId: "bond-1", dueTurn: 96, faceDueLocal: 1000, escrowLocal: 1000 }],
      interest: [],
    });
    expect(result).toMatchObject({
      status: "current",
      items: [],
      unpaidPrincipalLocal: 0,
      unpaidInterestLocal: 0,
      overdueCount: 0,
    });
  });

  it("qualifies overdue bonds only when each has a recorded unpaid principal claim", () => {
    const items = assessSovereignPaymentDistress({
      principal: [
        { bondId: "a", dueTurn: 96, faceDueLocal: 1000, escrowLocal: 0 },
        { bondId: "b", dueTurn: 96, faceDueLocal: 1000, escrowLocal: 0 },
      ],
      interest: [],
    }).items;
    expect(paymentDistressCoversOverdueBonds(items, ["a", "b"])).toBe(true);
    expect(paymentDistressCoversOverdueBonds(items, ["a", "missing"])).toBe(false);
    expect(paymentDistressCoversOverdueBonds([], ["a"])).toBe(false);
    expect(paymentDistressCoversOverdueBonds([], [])).toBe(true);
  });

  it("grades post-cure recovery by repeated defaults inside the bounded lookback", () => {
    const first = buildPaymentDistressRecovery({
      kind: "default",
      declaredTurn: 97,
      resolvedTurn: 99,
      peakUnpaidLocal: 8_897_582_000,
    });
    expect(first.recovery).toMatchObject({
      sinceTurn: 99,
      untilTurn: 123,
      ceiling: "A",
      premium: 0.02,
      defaultsInWindow: 1,
    });
    expect(first.history).toHaveLength(1);
    const second = buildPaymentDistressRecovery({
      priorHistory: first.history,
      kind: "default",
      declaredTurn: 130,
      resolvedTurn: 131,
      peakUnpaidLocal: 2_000_000,
    });
    expect(second.recovery).toMatchObject({ untilTurn: 179, ceiling: "BBB", premium: 0.03 });
    const third = buildPaymentDistressRecovery({
      priorHistory: second.history,
      kind: "default",
      declaredTurn: 200,
      resolvedTurn: 201,
      peakUnpaidLocal: 1_000_000,
    });
    expect(third.recovery).toMatchObject({ untilTurn: 273, ceiling: "BB", premium: 0.04 });
    const arrearsOnly = buildPaymentDistressRecovery({
      priorHistory: [
        {
          kind: "arrears",
          declaredTurn: 10,
          resolvedTurn: 11,
          outcome: "cured",
          peakUnpaidLocal: 100,
        },
        {
          kind: "default",
          declaredTurn: 20,
          resolvedTurn: 21,
          outcome: "cured",
          peakUnpaidLocal: 100,
        },
      ],
      kind: "arrears",
      declaredTurn: 500,
      resolvedTurn: 501,
      peakUnpaidLocal: 50,
    });
    expect(arrearsOnly.recovery).toMatchObject({
      untilTurn: 513,
      ceiling: "A",
      premium: 0.01,
      defaultsInWindow: 0,
    });
  });

  it("closes an active ledger on resolution and keeps the episode in history", () => {
    const record = {
      status: "default" as const,
      declaredTurn: 41,
      updatedTurn: 50,
      currencyCode: "TRN",
      items: [
        {
          sourceId: "bond-1",
          kind: "principal" as const,
          dueTurn: 41,
          amountDueLocal: 120,
          escrowLocal: 20,
          unpaidLocal: 100,
        },
      ],
      unpaidPrincipalLocal: 100,
      unpaidInterestLocal: 0,
      totalUnpaidLocal: 100,
      partialRepaymentLocal: 20,
      resolvedTurn: null,
      resolution: null,
    };
    const resolved = resolvePaymentDistressRecord(record, "restructure", 52);
    expect(resolved).toMatchObject({
      status: "restructuring",
      resolvedTurn: 52,
      resolution: "restructure",
      items: [],
      unpaidPrincipalLocal: 0,
      unpaidInterestLocal: 0,
      totalUnpaidLocal: 0,
      history: [
        {
          kind: "default",
          declaredTurn: 41,
          resolvedTurn: 52,
          outcome: "restructured",
          peakUnpaidLocal: 100,
        },
      ],
      recovery: {
        sinceTurn: 52,
        untilTurn: 76,
        ceiling: "A",
        premium: 0.02,
        defaultsInWindow: 1,
      },
    });
    expect(activePaymentDistressForReport(resolved)).toBeNull();
    const second = resolvePaymentDistressRecord(
      { ...record, declaredTurn: 60, updatedTurn: 61, history: resolved.history },
      "restructure",
      63
    );
    expect(second.recovery).toMatchObject({
      untilTurn: 111,
      ceiling: "BBB",
      premium: 0.03,
      defaultsInWindow: 2,
    });
    const repudiated = resolvePaymentDistressRecord(record, "repudiate", 70);
    expect(repudiated.status).toBe("repudiated");
    expect(repudiated.history?.[0]?.outcome).toBe("repudiated");
  });

  it("records a resolved arrears-only episode without counting it as a default", () => {
    const arrearsRecord = {
      status: "arrears",
      declaredTurn: 46,
      updatedTurn: 46,
      currencyCode: "TRN",
      items: [],
      unpaidPrincipalLocal: 0,
      unpaidInterestLocal: 1_000,
      totalUnpaidLocal: 1_000,
      partialRepaymentLocal: 0,
      resolvedTurn: null,
      resolution: null,
    } as import("@/lib/db/types/budget").SovereignPaymentDistressRecord;
    const resolved = resolvePaymentDistressRecord(arrearsRecord, "restructure", 47);
    expect(resolved.history?.[0]).toMatchObject({ kind: "arrears", outcome: "restructured" });
    expect(resolved.recovery).toMatchObject({
      ceiling: "A",
      premium: 0.01,
      defaultsInWindow: 0,
      untilTurn: 59,
    });
  });

  it("reports only active unpaid distress as currently unpaid", () => {
    const base = {
      declaredTurn: 97,
      updatedTurn: 97,
      currencyCode: "TRN",
      items: [],
      unpaidPrincipalLocal: 10,
      unpaidInterestLocal: 0,
      totalUnpaidLocal: 10,
      partialRepaymentLocal: 0,
      resolvedTurn: null,
      resolution: null,
    };
    expect(activePaymentDistressForReport({ ...base, status: "default" })).not.toBeNull();
    expect(activePaymentDistressForReport({ ...base, status: "repaid" })).toBeNull();
    expect(
      activePaymentDistressForReport({
        ...base,
        status: "default",
        unpaidPrincipalLocal: 0,
        totalUnpaidLocal: 0,
      })
    ).toBeNull();
  });

  it("caps rating and confidence for a default and leaves confidence alone when unknown", () => {
    expect(paymentDistressCreditRating("default")).toBe("CCC");
    expect(paymentDistressCreditRating("arrears")).toBe("BB");
    expect(paymentDistressCreditRating("current")).toBeNull();
    expect(adjustedInvestorConfidenceForPaymentDistress(85, "default")).toBe(65);
    expect(adjustedInvestorConfidenceForPaymentDistress(5, "arrears")).toBe(0);
    expect(adjustedInvestorConfidenceForPaymentDistress(undefined, "default")).toBeUndefined();
  });
});
