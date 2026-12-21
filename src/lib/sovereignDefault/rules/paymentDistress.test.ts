import { describe, expect, it } from "vitest";
import {
  adjustedInvestorConfidenceForPaymentDistress,
  assessSovereignPaymentDistress,
  paymentDistressCoversOverdueBonds,
  paymentDistressCreditRating,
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

  it("caps rating and confidence for a default and leaves confidence alone when unknown", () => {
    expect(paymentDistressCreditRating("default")).toBe("CCC");
    expect(paymentDistressCreditRating("arrears")).toBe("BB");
    expect(paymentDistressCreditRating("current")).toBeNull();
    expect(adjustedInvestorConfidenceForPaymentDistress(85, "default")).toBe(65);
    expect(adjustedInvestorConfidenceForPaymentDistress(5, "arrears")).toBe(0);
    expect(adjustedInvestorConfidenceForPaymentDistress(undefined, "default")).toBeUndefined();
  });
});
