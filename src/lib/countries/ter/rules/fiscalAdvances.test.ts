import { describe, expect, it } from "vitest";
import {
  terenaFiscalAdvance,
  terenaFiscalAdvanceOutcome,
  terenaFiscalAdvanceReturn,
  type TerenaFiscalAdvanceContext,
} from "./fiscalAdvances";
import { TERENA_PRIMARY_APPROPRIATIONS } from "./fiscalAuthority";

const context: TerenaFiscalAdvanceContext = {
  worldEpoch: "fixture",
  turn: 1,
  supplyRevision: 4,
  treasuryCash: 1000,
  spentInPeriod: {},
  spentInTurn: {},
  localPerAnchor: 2,
  law: {
    policy: "TER-DEV-FISCAL-1",
    billId: "111111111111111111111111",
    kind: "annual",
    periodStart: 1,
    effectiveTurn: 1,
    through: 39,
    lines: [],
  },
};

describe("conserved combined fiscal advances", () => {
  it("records zero applicable market work without creating cash or consuming authority", () => {
    const advance = terenaFiscalAdvance({ ...context, rows: [] });
    expect(advance.legs).toEqual([]);
    expect(advance.event.amount).toBe(0);
    const returned = terenaFiscalAdvanceReturn({
      ...context,
      advance: {
        key: advance.key,
        turn: 1,
        periodStart: 1,
        worldEpoch: "fixture",
        billId: context.law!.billId,
        rows: [],
      },
      rows: [],
    });
    expect(returned.legs).toEqual([]);
    expect(returned.event.meta?.advanceKey).toBe(advance.key);
  });
  it("returns unused procurement to its original authority after expiry without reclaiming household income", () => {
    const advance = {
      key: "terena-market-advance:fixture:1",
      worldEpoch: "fixture",
      turn: 1,
      periodStart: 1,
      billId: context.law!.billId,
      rows: [
        {
          purpose: "healthcare" as const,
          walletId: "public",
          walletKind: "publicBuyer" as const,
          amount: 200,
        },
        {
          purpose: "socialSecurity" as const,
          walletId: "households",
          walletKind: "households" as const,
          amount: 100,
        },
      ],
    };
    const request = {
      ...context,
      turn: 40,
      advance,
      spentInPeriod: { healthcare: 200 },
      spentInTurn: { healthcare: 200 },
      rows: [{ purpose: "healthcare" as const, walletId: "public", amount: 80 }],
    };
    const result = terenaFiscalAdvanceReturn(request);
    expect(result.legs.map((leg) => [leg.kind, leg.amount])).toEqual([
      ["debit", 80],
      ["credit", 80],
    ]);
    expect(result.legs[1].inc).toEqual({
      "legislativeSupply.revision": 1,
      "legislativeSupply.cashSpentByPeriod.1.healthcare": -80,
      "legislativeSupply.cashSpentByTurn.1.healthcare": -80,
    });
    expect(() =>
      terenaFiscalAdvanceReturn({
        ...request,
        rows: [
          { purpose: "healthcare", walletId: "public", amount: 120 },
          { purpose: "healthcare", walletId: "public", amount: 120 },
        ],
      })
    ).toThrow("original public advance");
    expect(() =>
      terenaFiscalAdvanceReturn({
        ...request,
        rows: [{ purpose: "socialSecurity", walletId: "households", amount: 80 }],
      })
    ).toThrow("original public advance");
    expect(() =>
      terenaFiscalAdvanceReturn({ ...request, spentInTurn: { healthcare: 20 } })
    ).toThrow("recorded consumption");
  });
  it("caps a floating-point return at actual public wallet cash within tolerance", () => {
    const available = 1_520_847.9976970437;
    const request = {
      ...context,
      advance: {
        key: "terena-market-advance:fixture:1",
        turn: 1,
        periodStart: 1,
        worldEpoch: "fixture",
        billId: context.law!.billId,
        rows: [
          {
            purpose: "healthcare" as const,
            walletId: "public",
            walletKind: "publicBuyer" as const,
            amount: 1_524_790.086206897,
          },
        ],
      },
      spentInPeriod: { healthcare: 1_524_790.086206897 },
      spentInTurn: { healthcare: 1_524_790.086206897 },
      rows: [
        {
          purpose: "healthcare" as const,
          walletId: "public",
          amount: 1_520_847.9976970439,
        },
      ],
      walletCash: { public: available },
    };
    const returned = terenaFiscalAdvanceReturn(request);
    expect(returned.legs[0].amount).toBeLessThanOrEqual(available);
    expect(returned.legs[0].amount).toBeGreaterThan(available - 0.000001);
    expect(returned.legs[1].amount).toBe(returned.legs[0].amount);
    expect(() =>
      terenaFiscalAdvanceReturn({ ...request, walletCash: { public: available - 1 } })
    ).toThrow("available public wallet cash");
  });
  it("funds procurement and household transfers with one shared Treasury debit", () => {
    const plan = terenaFiscalAdvance({
      ...context,
      rows: [
        { purpose: "healthcare", walletId: "public", walletKind: "publicBuyer", amount: 200 },
        { purpose: "education", walletId: "public", walletKind: "publicBuyer", amount: 100 },
        { purpose: "socialSecurity", walletId: "households", walletKind: "households", amount: 50 },
      ],
    });
    expect(plan.legs.map((leg) => [leg.kind, leg.amount])).toEqual([
      ["debit", 350],
      ["credit", 300],
      ["credit", 50],
    ]);
    expect(plan.legs[0].inc).toMatchObject({
      "legislativeSupply.cashSpentByTurn.1.healthcare": 200,
      "legislativeSupply.cashSpentByTurn.1.education": 100,
      "legislativeSupply.cashSpentByTurn.1.socialSecurity": 50,
      "legislativeSupply.revision": 1,
    });
    expect(plan.legs[0].filter).toMatchObject({
      treasuryCashLocal: 1000,
      "legislativeSupply.revision": 4,
    });
  });

  it("refuses aggregate overdrafts even when individual purpose payments fit", () => {
    expect(() =>
      terenaFiscalAdvance({
        ...context,
        rows: [
          { purpose: "healthcare", walletId: "public", walletKind: "publicBuyer", amount: 600 },
          {
            purpose: "socialSecurity",
            walletId: "households",
            walletKind: "households",
            amount: 600,
          },
        ],
      })
    ).toThrow("combined advances");
  });

  it("separates an adverse cash shortfall from invalid appropriation authority", () => {
    const rows = [
      {
        purpose: "healthcare" as const,
        walletId: "public",
        walletKind: "publicBuyer" as const,
        amount: 600,
      },
      {
        purpose: "socialSecurity" as const,
        walletId: "households",
        walletKind: "households" as const,
        amount: 600,
      },
    ];
    const outcome = terenaFiscalAdvanceOutcome({ ...context, rows });
    if (outcome.status !== "unfunded") throw new Error("Expected a treasury shortfall");
    expect(outcome.amount).toBe(1200);
    expect(outcome.treasuryCash).toBe(1000);
    expect(outcome.shortfall).toBe(200);
    expect(outcome.byPurpose).toEqual({ healthcare: 600, socialSecurity: 600 });
    expect(() =>
      terenaFiscalAdvanceOutcome({
        ...context,
        treasuryCash: 1,
        spentInPeriod: { healthcare: TERENA_PRIMARY_APPROPRIATIONS.healthcare.annual - 100 },
        rows: [rows[0]],
      })
    ).toThrow("exhausted");
  });

  it("aggregates one purpose across recipients before checking its remaining authority", () => {
    expect(() =>
      terenaFiscalAdvance({
        ...context,
        spentInPeriod: { healthcare: 226_800_000_000 - 100 },
        rows: [
          { purpose: "healthcare", walletId: "a", walletKind: "publicBuyer", amount: 60 },
          { purpose: "healthcare", walletId: "b", walletKind: "publicBuyer", amount: 60 },
        ],
      })
    ).toThrow("exhausted");
  });
});
