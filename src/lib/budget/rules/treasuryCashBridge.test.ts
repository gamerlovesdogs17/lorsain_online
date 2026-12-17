import { describe, expect, it } from "vitest";
import { sovereignClaimCashShortfall, treasuryCashBridge } from "./treasuryCashBridge";

describe("treasury cash bridge", () => {
  it("reconciles settled cash without treating shadow accrual or escrow as cash", () => {
    const result = treasuryCashBridge({
      openingCashLocal: 50_000_000_000,
      closingCashLocal: 4_284_972_325.22972,
      movements: [
        { source: "primary placement", amountLocal: 14_539_696_000 },
        { source: "maturity settlement", amountLocal: -44_558_964_000 },
        { source: "funded coupons", amountLocal: -15_695_834_170.037502 },
        { source: "corporate tax", amountLocal: 74_495.26723312138 },
      ],
    });
    expect(result.reconciled).toBe(true);
    expect(result.rows.reduce((sum, row) => sum + row.amountLocal, 0)).toBe(result.movementLocal);
    expect(result.unexplainedLocal).toBeCloseTo(0, 4);
  });

  it("does not hide a missing cent or a duplicate movement", () => {
    for (const amountLocal of [20.01, 40])
      expect(
        treasuryCashBridge({
          openingCashLocal: 50_000_000_000,
          closingCashLocal: 50_000_000_020,
          movements: [{ source: "receipt", amountLocal }],
        }).reconciled
      ).toBe(false);
  });

  it("combines labelled sources while retaining independent inflows and outflows", () => {
    const result = treasuryCashBridge({
      openingCashLocal: 10,
      closingCashLocal: 13,
      movements: [
        { source: "tax", amountLocal: 3 },
        { source: "tax", amountLocal: 2 },
        { source: "procurement", amountLocal: -2 },
      ],
    });
    expect(result.rows).toEqual([
      { source: "tax", amountLocal: 5 },
      { source: "procurement", amountLocal: -2 },
    ]);
    expect(result.reconciled).toBe(true);
  });

  it("reports unpaid principal net of actual escrow, without netting treasury cash", () => {
    expect(
      sovereignClaimCashShortfall({ amountLocal: 23_625_000_000, escrowLocal: 1_229_207_000 })
    ).toBe(22_395_793_000);
    expect(sovereignClaimCashShortfall({ amountLocal: 100, escrowLocal: 0, paid: true })).toBe(0);
  });

  it("rejects invalid evidence", () => {
    expect(() =>
      treasuryCashBridge({
        openingCashLocal: 0,
        closingCashLocal: 0,
        movements: [
          { source: "overflow", amountLocal: 1e308 },
          { source: "overflow", amountLocal: 1e308 },
        ],
      })
    ).toThrow();
    expect(() => sovereignClaimCashShortfall({ amountLocal: 10, escrowLocal: 11 })).toThrow();
    expect(() =>
      treasuryCashBridge({ openingCashLocal: 0, closingCashLocal: NaN, movements: [] })
    ).toThrow();
  });
});
