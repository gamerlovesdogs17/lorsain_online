import {
  treasuryAccrualWithBankCouponReserve,
  treasuryAccrualLegs,
} from "../../src/lib/budget/rules/treasuryAccrual";
import { TURNS_PER_YEAR } from "../../src/lib/constants/calendar";
import { countriesByTier, isShippingPreset, tierFor } from "../../src/lib/world/eraRoster";
import { STALE_PROGRESS_GAME_STATE_UNSET } from "../../src/lib/admin/resetWorld/rules/gameStateFields";
import { planGameStateRebuild } from "../../src/lib/admin/resetContract/rules/gameStateRebuild";
import { resolveRetirementAgeEligible } from "../../src/lib/constants/laborAge";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "mongodb";
import { createInMemoryDb } from "../../src/lib/test-utils/inMemoryDb";
import { seedTerenaLabour } from "../../src/lib/countries/ter/seedLabour";
import { seedTerenaEconomy } from "../../src/lib/countries/ter/seedEconomy";
import { terenaOpeningLabour } from "../../src/lib/countries/ter/rules/labour";
import { terenaOpeningRegions } from "../../src/lib/countries/ter/openingRegions";
import snapshot from "../../src/lib/countries/ter/data/terena_provisional_economy_2028.json";

function fixture(preset: string, currentTurn = 0) {
  const db = createInMemoryDb();
  db.seed("gameState", [{ _id: "current", preset, currentTurn, isActive: false }]);
  return db;
}

test("actual native employment rules preserve the 21-region labor stocks", () => {
  const rows = terenaOpeningLabour(snapshot, 0);
  assert.equal(
    rows.reduce((sum, row) => sum + row.employment.laborForce, 0),
    34_379_828
  );
  assert.ok(
    Math.abs(rows.reduce((sum, row) => sum + row.employment.backgroundEmployed, 0) - 31_715_374) <
      1e-6
  );
  assert.ok(
    rows.every(
      (row) => row.employment.corporateEmployed === 0 && !row.employment.corporateDemandKnown
    )
  );
});

test("country region provider supplies heterogeneous native GDP and preserved population", () => {
  const rows = terenaOpeningRegions();
  assert.equal(rows.length, 21);
  assert.equal(
    rows.reduce((sum, row) => sum + row.population, 0),
    72_000_000
  );
  assert.equal(
    rows.reduce((sum, row) => sum + row.workingAgePopulation, 0),
    46_459_241
  );
  assert.ok(Math.abs(rows.reduce((sum, row) => sum + row.gdp, 0) - 3_240_000) < 1e-6);
  assert.ok(
    new Set(rows.map((row) => Math.round((row.gdp * 1_000_000) / row.population))).size > 10
  );
});

test("native labor persistence refuses to manufacture missing census baselines", async () => {
  const db = fixture("2028-default");
  const result = await seedTerenaLabour(db as unknown as Db);
  assert.equal(result.initialized, 0);
  assert.equal(result.missingBaselineIds.length, 21);
  assert.equal(await db.collection("macroMetrics").countDocuments(), 0);
});

test("native labor writes reconcile, are retry-safe and retain fixture metric categories", async () => {
  const db = fixture("2028-default");
  db.seed(
    "macroMetrics",
    snapshot.provinces.map((row) => ({
      _id: row.id,
      countryId: "TER",
      lastUpdated: new Date("2028-01-01"),
      economic: Object.fromEntries(
        [
          "unemploymentRate",
          "medianIncome",
          "gdpGrowth",
          "povertyRate",
          "costOfLiving",
          "smallBusinessFormation",
        ].map((key) => [key, { value: 1 }])
      ),
      population: Object.fromEntries(
        ["populationGrowth", "urbanizationRate", "medianAge", "migrationRate"].map((key) => [
          key,
          { value: 1 },
        ])
      ),
    }))
  );
  assert.equal((await seedTerenaLabour(db as unknown as Db)).initialized, 21);
  const rows = await db.collection("macroMetrics").find({ countryId: "TER" }).toArray();
  assert.ok(
    Math.abs(
      rows.reduce(
        (sum, row) =>
          sum + Number((row.labourEmployment as { backgroundEmployed: number }).backgroundEmployed),
        0
      ) - 31_715_374
    ) < 1e-6
  );
  await db
    .collection("macroMetrics")
    .updateOne({ _id: "FDV" }, { $set: { "labourEmployment.backgroundEmployed": 123 } });
  assert.equal((await seedTerenaLabour(db as unknown as Db)).initialized, 0);
  const capital = await db.collection("macroMetrics").findOne({ _id: "FDV" });
  assert.equal(
    (capital?.labourEmployment as { backgroundEmployed: number }).backgroundEmployed,
    123
  );
  assert.deepEqual(
    capital?.population,
    Object.fromEntries(
      ["populationGrowth", "urbanizationRate", "medianAge", "migrationRate"].map((key) => [
        key,
        { value: 1 },
      ])
    )
  );
});

test("economic host rejects progressed or occupied worlds before any financial writes", async () => {
  for (const db of [fixture("2027-default"), fixture("2028-default", 2)]) {
    await assert.rejects(
      seedTerenaEconomy(db as unknown as Db, new Date("2028-01-01")),
      /empty opening/
    );
    assert.equal(await db.collection("federalBudget").countDocuments(), 0);
  }
  const occupied = fixture("2028-default");
  occupied.seed("characters", [{ _id: "player" }]);
  await assert.rejects(
    seedTerenaEconomy(occupied as unknown as Db, new Date("2028-01-01")),
    /empty opening/
  );
  assert.equal(await occupied.collection("centralBanks").countDocuments(), 0);
});

test("native 2027 roster and age defaults remain separate from the unshipped draft", () => {
  assert.equal(isShippingPreset("2028-default"), false);
  assert.equal(tierFor("2027-default", "TER"), "absent");
  assert.equal(countriesByTier("2027-default", "player").length, 2);
  assert.equal(countriesByTier("2027-default", "npp").length, 4);
  assert.equal(countriesByTier("2027-default", "background").length, 16);
  for (const field of ["workingAgeEligible", "retirementAgeEligible"])
    assert.ok(Object.hasOwn(STALE_PROGRESS_GAME_STATE_UNSET, field));
  const plan = planGameStateRebuild(
    ["_id", "retirementAgeEligible", "workingAgeEligible"],
    ["preset"],
    [],
    Object.keys(STALE_PROGRESS_GAME_STATE_UNSET)
  );
  assert.ok(plan.unset.includes("retirementAgeEligible"));
  assert.ok(plan.unset.includes("workingAgeEligible"));
  assert.equal(resolveRetirementAgeEligible({}), 64);
});

test("native treasury accrual converts annual TRN flows once using the game calendar", () => {
  const fiscal = snapshot.government;
  assert.equal(TURNS_PER_YEAR, 48);
  const receipt = treasuryAccrualWithBankCouponReserve(
    {
      turn: 1,
      openingCash: 0,
      currencyCode: "TRN",
      anchorRate: 2,
      ledgerShadow: true,
      annualRevenue: fiscal.annualRevenueTrn,
      annualPrimarySpending: fiscal.annualExpenditureTrn - fiscal.annualDebtInterestTrn,
      debtService: fiscal.annualDebtInterestTrn / TURNS_PER_YEAR,
      enforcement: 0,
    },
    0
  );
  assert.equal(receipt.components.revenue, 22_950_000_000);
  assert.equal(receipt.components.debtService, -1_755_000_000);
  assert.equal(receipt.cashDelta, -2_025_000_000);
  assert.equal(
    Object.values(receipt.components).reduce((a, b) => a + b, 0),
    receipt.cashDelta
  );
  const legs = treasuryAccrualLegs("TER", receipt);
  assert.equal(
    legs.reduce((sum, row) => sum + row.amount, 0),
    0
  );
  assert.equal(
    legs.reduce((sum, row) => sum + row.anchorAmount, 0),
    0
  );
});
