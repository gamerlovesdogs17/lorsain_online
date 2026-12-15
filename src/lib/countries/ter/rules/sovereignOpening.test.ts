import { describe, expect, it } from "vitest";
import { terenaSovereignOpening } from "./sovereignOpening";
import monetary from "../data/terena_monetary_opening_2028.json";
import {
  sovereignCouponBook,
  sovereignStockServiceRate,
} from "@/lib/budget/rules/sovereignDebtService";

describe("native Terena opening sovereign stock", () => {
  it("reconciles face, central-bank and institutional units without another debt issuance", () => {
    const rows = terenaSovereignOpening(monetary, 0);
    expect(sovereignCouponBook(rows)).toEqual({
      face: 2_106_000_000_000,
      annualCoupon: 84_240_000_000,
    });
    expect(rows.reduce((sum, r) => sum + r.centralBankHoldings * r.faceValue, 0)).toBe(
      540_000_000_000
    );
    expect(rows.reduce((sum, r) => sum + r.publicFloat * r.faceValue, 0)).toBe(1_566_000_000_000);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
    for (const r of rows) {
      expect(r.publicFloat + r.centralBankHoldings).toBe(r.totalIssued / r.faceValue);
      expect(r.maturityTurn - r.issuedAtTurn).toBe(r.maturityTurns);
      expect(r.maturityTurn).toBeGreaterThan(0);
      expect(r.marketPrice).toBeGreaterThan(0);
      expect(r.marketPrice).toBeLessThan(1);
    }
    expect(new Set(rows.map((r) => r.maturityTurn)).size).toBeGreaterThan(3);
    expect(
      sovereignStockServiceRate({
        principal: monetary.government.debtPrincipalTrn,
        book: sovereignCouponBook(rows),
        marginalRate: 0.09,
      })
    ).toBeCloseTo(0.04);
  });
  it("preserves remaining maturity offsets at opening turn one", () => {
    const zero = terenaSovereignOpening(monetary, 0),
      one = terenaSovereignOpening(monetary, 1);
    expect(one.map((r) => r.totalIssued)).toEqual(zero.map((r) => r.totalIssued));
    expect(one.map((r) => r.maturityTurn - 1)).toEqual(zero.map((r) => r.maturityTurn));
  });
  it.each([-1, 2, NaN, 0.5])("rejects an inadmissible opening turn %s", (turn) => {
    expect(() => terenaSovereignOpening(monetary, turn)).toThrow();
  });
});
