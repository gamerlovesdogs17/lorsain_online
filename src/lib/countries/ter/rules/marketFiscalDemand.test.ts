import { describe, expect, it } from "vitest";
import { settleProducerMarket } from "@/lib/market/producerMarket/rules";
import { publicOrders } from "@/lib/market/producerMarket/shadowRules";
import { shadowBook } from "@/lib/market/producerMarket/shadowCarryRules";
import { productionOrderOutcomes } from "@/lib/market/producerMarket/productionOrderOutcomes";
import type { PublicBudgetLinePurchase } from "@/lib/market/producerMarket/publicBuyerRules";
import {
  publicBuyerCloseBalanceProblem,
  terenaMarketAdvanceRows,
  terenaMarketReturnRows,
} from "./marketFiscalDemand";

const byBudgetLine: PublicBudgetLinePurchase[] = [
  { category: "healthcare", commodity: "pharmaceuticals", book: "world", amountLocal: 200 },
  { category: "other", commodity: "pharmaceuticals", book: "world", amountLocal: 100 },
  { category: "infrastructure", commodity: "freight", book: "state:P01", amountLocal: 100 },
];
const input = {
  publicWalletId: "public-fixture",
  localPerAnchor: 2,
  funding: { fundingLocal: 400, byBudgetLine },
  householdTransfers: [{ walletId: "household-fixture", amount: 25 }],
};

describe("native fiscal demand and cleared expenditure", () => {
  it("returns each purpose's unspent advance from actual funded trades while retaining household income", () => {
    const advances = terenaMarketAdvanceRows(input);
    const orders = publicOrders(
      [
        {
          accountId: input.publicWalletId,
          countryId: "TER",
          lines: byBudgetLine.map((line) => ({
            ...line,
            book: shadowBook(line.book, line.commodity, "TER"),
          })),
        },
      ],
      () => 10,
      1
    );
    const settled = settleProducerMarket({
      turn: 2,
      accounts: [
        { id: input.publicWalletId, cash: 400 },
        { id: "maker", cash: 0 },
      ],
      offers: [
        {
          id: "pharma-stock",
          accountId: "maker",
          commodity: "pharmaceuticals",
          book: "world",
          units: 10,
          unitPrice: 10,
        },
      ],
      orders,
    });
    const outcomes = productionOrderOutcomes(orders, settled.orders, new Map());
    const returns = terenaMarketReturnRows({ advanceRows: advances, outcomes, localPerAnchor: 2 });
    const forPurpose = (purpose: string) =>
      returns.filter((row) => row.purpose === purpose).reduce((sum, row) => sum + row.amount, 0);
    expect(forPurpose("healthcare")).toBeCloseTo(800 / 3, 8);
    expect(forPurpose("other")).toBeCloseTo(400 / 3, 8);
    expect(forPurpose("infrastructure")).toBe(200);
    expect(forPurpose("socialSecurity")).toBe(0);
    const advanced = advances.reduce((sum, row) => sum + row.amount, 0);
    const returned = returns.reduce((sum, row) => sum + row.amount, 0);
    const displayed = {
      treasury: 1000 - advanced + returned,
      publicBuyer:
        settled.accounts.find((row) => row.id === input.publicWalletId)!.cash * 2 - returned,
      household: advances
        .filter((row) => row.walletKind === "households")
        .reduce((sum, row) => sum + row.amount, 0),
      supplier: settled.accounts.find((row) => row.id === "maker")!.cash * 2,
    };
    expect(Object.values(displayed).reduce((sum, amount) => sum + amount, 0)).toBeCloseTo(1000, 8);
    expect(displayed.treasury).toBeCloseTo(750, 8);
    expect(displayed.supplier).toBe(200);
  });

  it("keeps treasury procurement receipts in the public buyer wallet after the advance closes", () => {
    expect(
      publicBuyerCloseBalanceProblem({ closingCash: 750000, openingCash: 750000, advanced: 1e9 })
    ).toBeNull();
    expect(
      publicBuyerCloseBalanceProblem({ closingCash: 1750000, openingCash: 750000, advanced: 1e9 })
    ).toMatch(/differs/);
    expect(
      publicBuyerCloseBalanceProblem({ closingCash: -1, openingCash: 0, advanced: 1e9 })
    ).toMatch(/invalid/);
    expect(
      publicBuyerCloseBalanceProblem({ closingCash: 750000, openingCash: null, advanced: 1e9 })
    ).toBeNull();
  });

  it("refuses newly added public demand without its budget-purpose funding rows", () => {
    expect(() =>
      terenaMarketAdvanceRows({ ...input, funding: { ...input.funding, fundingLocal: 401 } })
    ).toThrow("provenance");
  });

  it("requires actual cleared costs rather than inferring expense from delivered units", () => {
    const advances = terenaMarketAdvanceRows(input);
    expect(() =>
      terenaMarketReturnRows({
        advanceRows: advances,
        localPerAnchor: 2,
        outcomes: [
          { accountId: input.publicWalletId, commodity: "pharmaceuticals", book: "world" },
        ],
      })
    ).toThrow("actual native cleared expenditure");
  });
});
