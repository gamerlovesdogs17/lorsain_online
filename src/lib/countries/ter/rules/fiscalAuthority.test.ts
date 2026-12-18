import { describe, expect, it } from "vitest";
import {
  terenaBackgroundTax,
  terenaFiscalPayment,
  terenaCashFilingProblem,
  TERENA_PRIMARY_APPROPRIATIONS,
  type TerenaCashLaw,
} from "./fiscalAuthority";
import {
  terenaInstitutionalAllocation,
  TERENA_INSTITUTIONAL_OPENING_ALLOCATION,
} from "./institutionalLiquidity";

const law: TerenaCashLaw = {
  policy: "TER-DEV-FISCAL-1",
  billId: "111111111111111111111111",
  kind: "annual",
  periodStart: 1,
  effectiveTurn: 1,
  through: 48,
  lines: [],
};
const payment = {
  worldEpoch: "world",
  turn: 1,
  operationId: "invoice-1",
  law,
  supplyRevision: 2,
  purpose: "healthcare" as const,
  positionId: "minister_of_health",
  amount: 100,
  spentInPeriod: 0,
  spentInTurn: 0,
  treasuryCash: 200,
  essential: true,
  newProject: false,
  recipient: { kind: "background" as const },
  localPerAnchor: 2,
};

describe("native Terena fiscal authority", () => {
  it("accepts only the approved national annual or continuing cash instrument", () => {
    const plan = { kind: "annual", lines: [], terenaCashPolicy: law.policy };
    expect(terenaCashFilingProblem({ countryId: "TER" }, plan)).toBeNull();
    expect(terenaCashFilingProblem({ countryId: "US" }, plan)).toBeTruthy();
    expect(terenaCashFilingProblem({ countryId: "TER", stateId: "P01" }, plan)).toBeTruthy();
    expect(
      terenaCashFilingProblem({ countryId: "TER" }, { ...plan, kind: "omnibus" })
    ).toBeTruthy();
    expect(
      terenaCashFilingProblem(
        { countryId: "TER" },
        {
          ...plan,
          lines: [{ programId: "healthcare", percent: 101 }],
        }
      )
    ).toBeTruthy();
  });
  it("retains the annual fiscal envelope and maps all twelve portfolios without duplicate allocations", () => {
    const rows = Object.values(TERENA_PRIMARY_APPROPRIATIONS);
    expect(rows.reduce((sum, row) => sum + row.annual, 0)).toBe(1_114_560_000_000);
    expect(rows.reduce((sum, row) => sum + row.annual, 0) + 84_240_000_000).toBe(1_198_800_000_000);
    expect(new Set(rows.flatMap((row) => row.ministries)).size).toBe(12);
  });

  it("consumes legal authority and treasury cash together, with the same amendment fence", () => {
    const result = terenaFiscalPayment(payment);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.reason);
    expect(result.transition.legs.map((leg) => [leg.kind, leg.amount])).toEqual([
      ["debit", 100],
      ["credit", 100],
    ]);
    expect(result.transition.legs[0].inc).toEqual({
      "legislativeSupply.cashSpentByPeriod.1.healthcare": 100,
      "legislativeSupply.cashSpentByTurn.1.healthcare": 100,
      "legislativeSupply.revision": 1,
    });
    expect(result.transition.legs.some((leg) => leg.kind === "mint")).toBe(false);
  });

  it.each([
    { law: undefined },
    { treasuryCash: 99 },
    { positionId: "minister_of_finance" },
    { spentInPeriod: 226_800_000_000 },
    { turn: 49 },
    { amount: NaN },
    { amount: -1 },
  ])(
    "refuses missing authority, wrong portfolio, exhausted authority and unfunded spending: %j",
    (change) => {
      expect(terenaFiscalPayment({ ...payment, ...change }).ok).toBe(false);
    }
  );

  it("bounds continuing supply by original law, essential purpose, remaining authority and per-turn ceiling", () => {
    const continuing: TerenaCashLaw = {
      ...law,
      billId: "222222222222222222222222",
      originalBillId: law.billId,
      kind: "continuation",
      effectiveTurn: 49,
      through: 52,
    };
    const base = { ...payment, law: continuing, turn: 49 };
    expect(terenaFiscalPayment(base).ok).toBe(true);
    for (const change of [
      { essential: false },
      { newProject: true },
      { turn: 53 },
      { spentInTurn: 226_800_000_000 / 48 },
      { spentInPeriod: 226_800_000_000 },
    ])
      expect(terenaFiscalPayment({ ...base, ...change }).ok).toBe(false);
    expect(
      terenaFiscalPayment({ ...base, law: { ...continuing, originalBillId: undefined } }).ok
    ).toBe(false);
  });

  it("collects finite background tax net of actual modeled receipts without minting or duplicating withholding", () => {
    const result = terenaBackgroundTax({
      worldEpoch: "world",
      turn: 1,
      law,
      supplyRevision: 2,
      annualRevenue: 1_101_600_000_000,
      corporateReceiptsLocal: 12_345.25,
      backgroundCash: 100_000_000_000,
      treasuryCash: 50_000_000_000,
      localPerAnchor: 2,
    });
    expect(result.event.amount! + 12_345.25).toBe(22_950_000_000);
    expect(result.legs.map((leg) => leg.kind)).toEqual(["debit", "credit"]);
    expect(result.legs[0].path).toBe("externalBroadMoney");
    expect(result.legs[1].path).toBe("treasuryCashLocal");
    expect(() =>
      terenaBackgroundTax({
        worldEpoch: "world",
        turn: 1,
        law,
        supplyRevision: 2,
        annualRevenue: 1_101_600_000_000,
        corporateReceiptsLocal: 0,
        backgroundCash: 10,
        treasuryCash: 50_000_000_000,
        localPerAnchor: 2,
      })
    ).toThrow("Insufficient");
  });

  it("funds the institutional buyer from existing stock once without changing sovereign principal", () => {
    const plan = terenaInstitutionalAllocation({
      worldEpoch: "world",
      turn: 1,
      backgroundCash: 3_606_000_000_000,
      poolCash: 0,
      localPerAnchor: 2,
    });
    expect(plan.legs.map((leg) => leg.amount)).toEqual([
      TERENA_INSTITUTIONAL_OPENING_ALLOCATION,
      TERENA_INSTITUTIONAL_OPENING_ALLOCATION,
    ]);
    expect(plan.legs[1].inc).toEqual({ "lifetime.openingAllocationIn": 369_900_000_000 });
    expect(plan.legs.map((leg) => leg.collection)).toEqual(["centralBanks", "bondMarketPools"]);
    expect(plan.legs.some((leg) => leg.kind === "mint" || leg.collection === "bonds")).toBe(false);
    expect(() =>
      terenaInstitutionalAllocation({
        worldEpoch: "world",
        turn: 13,
        backgroundCash: 3_606_000_000_000,
        poolCash: 0,
        localPerAnchor: 2,
      })
    ).toThrow();
  });
});
