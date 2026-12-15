import { describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { seedTerenaEconomy } from "./seedEconomy";
import { seedTERRegions } from "@/lib/admin/seed/seedTER";
import {
  buildNationalBudgetSeed,
  getNationalBudgetSeedConfigsForPreset,
} from "@/lib/seeds/reference/budgets";
import { terenaBudgetConfig } from "./budget";

const now = new Date("2028-01-01T00:00:00Z");
function fixture(preset = "2028-default", currentTurn = 0) {
  const db = createInMemoryDb();
  db.seed("gameState", [{ _id: "current", preset, currentTurn, isActive: false }]);
  return db;
}

describe("native Terena economic initialization", () => {
  it("uses the native annual budget builder, separating interest from programs", () => {
    const config = terenaBudgetConfig(now);
    const budget = buildNationalBudgetSeed(config);
    expect(budget.revenue.total).toBe(1_101_600_000_000);
    expect(budget.revenue.other).toBe(0);
    expect(budget.spending.total).toBe(1_198_800_000_000);
    expect(budget.spending.debtInterest).toBe(84_240_000_000);
    expect(Object.values(budget.spending.byCategory).reduce((a, b) => a + b, 0)).toBe(
      budget.spending.total - budget.spending.debtInterest
    );
    expect(budget.surplus).toBe(-97_200_000_000);
    expect(budget.debtToGdpRatio).toBe(0.65);
    expect(
      getNationalBudgetSeedConfigsForPreset("2028-default").map((row) => row.countryId)
    ).toEqual(["TER"]);
    expect(
      getNationalBudgetSeedConfigsForPreset("2027-default").some((row) => row.countryId === "TER")
    ).toBe(false);
  });

  it("persists native records and preserves changed balances, rates and region GDP on retry", async () => {
    const db = fixture();
    const handle = db as unknown as Db;
    await seedTerenaEconomy(handle, now);
    await seedTERRegions(handle, false, () => {});
    const budget = await db.collection("federalBudget").findOne({ _id: "TER" });
    expect(budget?.currencyCode).toBe("TRN");
    expect((await db.collection("exchangeRates").findOne({ _id: "TER" }))?.rate).toBe(2);
    expect((await db.collection("centralBanks").findOne({ _id: "TER" }))?.primeRate).toBe(4.5);
    const regions = await db.collection("states").find({ countryId: "TER" }).toArray();
    expect(regions.reduce((sum, row) => sum + Number(row.gdp), 0)).toBeCloseTo(3_240_000, 6);
    expect(regions.reduce((sum, row) => sum + Number(row.workingAgePopulation), 0)).toBe(
      46_459_241
    );
    await db
      .collection("federalBudget")
      .updateOne({ _id: "TER" }, { $set: { treasuryCashLocal: 123 } });
    await db.collection("exchangeRates").updateOne({ _id: "TER" }, { $set: { rate: 2.1 } });
    await db.collection("centralBanks").updateOne({ _id: "TER" }, { $set: { primeRate: 4.75 } });
    await db.collection("states").updateOne({ _id: "P01" }, { $set: { gdp: 999 } });
    await seedTerenaEconomy(handle, now);
    await seedTERRegions(handle, false, () => {});
    expect(await db.collection("federalBudget").countDocuments()).toBe(1);
    expect((await db.collection("federalBudget").findOne({ _id: "TER" }))?.treasuryCashLocal).toBe(
      123
    );
    expect((await db.collection("exchangeRates").findOne({ _id: "TER" }))?.rate).toBe(2.1);
    expect((await db.collection("centralBanks").findOne({ _id: "TER" }))?.primeRate).toBe(4.75);
    expect((await db.collection("states").findOne({ _id: "P01" }))?.gdp).toBe(999);
    expect(
      (await db.collection("gameState").findOne({ _id: "current" }))?.forexEnabled
    ).toBeUndefined();
  });

  it.each([
    ["2027-default", 0],
    ["2028-default", 2],
  ])("rejects %s at turn %i before writes", async (preset, turn) => {
    const db = fixture(preset, turn);
    await expect(seedTerenaEconomy(db as unknown as Db, now)).rejects.toThrow(/empty opening/);
    await expect(seedTERRegions(db as unknown as Db, true, () => {})).rejects.toThrow(
      /empty opening/
    );
    expect(await db.collection("federalBudget").countDocuments()).toBe(0);
    expect(await db.collection("states").countDocuments()).toBe(0);
  });

  it("rejects player characters and conflicting identities without financial writes", async () => {
    const occupied = fixture();
    occupied.seed("characters", [{ _id: "player" }]);
    await expect(seedTerenaEconomy(occupied as unknown as Db, now)).rejects.toThrow(
      /empty opening/
    );
    const conflicting = fixture();
    conflicting.seed("centralBanks", [{ _id: "TER", countryId: "US" }]);
    await expect(seedTerenaEconomy(conflicting as unknown as Db, now)).rejects.toThrow(
      /another country/
    );
    expect(await conflicting.collection("federalBudget").countDocuments()).toBe(0);
    expect(await conflicting.collection("exchangeRates").countDocuments()).toBe(0);
  });

  it.each([{ isActive: true }, { isActive: undefined }, { isActive: false, isProcessing: true }])(
    "rejects a running or unqualified draft before writes: %o",
    async (state) => {
      const db = fixture();
      await db.collection("gameState").updateOne({ _id: "current" }, { $set: state });
      await expect(seedTerenaEconomy(db as unknown as Db, now)).rejects.toThrow(/empty opening/);
      await expect(seedTERRegions(db as unknown as Db, true, () => {})).rejects.toThrow(
        /empty opening/
      );
      expect(await db.collection("federalBudget").countDocuments()).toBe(0);
      expect(await db.collection("states").countDocuments()).toBe(0);
    }
  );
});
