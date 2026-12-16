import { describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { seedTerenaLabour } from "./seedLabour";
import { terenaOpeningLabour } from "./rules/labour";
import snapshot from "./data/terena_provisional_economy_2028.json";
import { computeNationalMetrics } from "@/lib/nationalMetrics";
import { terenaOpeningRegions } from "./openingRegions";
import { macroMetricsCollection } from "@/lib/db/repositories/macroMetrics";

function fixture() {
  const db = createInMemoryDb();
  db.seed("gameState", [
    { _id: "current", preset: "2028-default", currentTurn: 0, isActive: false },
  ]);
  return db;
}

describe("Terena native employment mapping", () => {
  it("reconciles employment without counting candidate-company jobs twice", () => {
    const rows = terenaOpeningLabour(snapshot, 0);
    expect(rows.reduce((sum, row) => sum + row.employment.laborForce, 0)).toBe(34_379_828);
    expect(rows.reduce((sum, row) => sum + row.employment.backgroundEmployed, 0)).toBeCloseTo(
      31_715_374,
      5
    );
    expect(
      rows.every(
        (row) => row.employment.corporateEmployed === 0 && !row.employment.corporateDemandKnown
      )
    ).toBe(true);
  });

  it("does not create invalid partial macro records when census baselines are unavailable", async () => {
    const db = fixture();
    const result = await seedTerenaLabour(db as unknown as Db);
    expect(result.initialized).toBe(0);
    expect(result.missingBaselineIds).toHaveLength(21);
    expect(await db.collection("macroMetrics").countDocuments()).toBe(0);
  });

  it("enriches complete native baselines once and preserves subsequent employment", async () => {
    const db = fixture();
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
    expect((await seedTerenaLabour(db as unknown as Db)).initialized).toBe(21);
    db.seed("states", terenaOpeningRegions());
    await computeNationalMetrics(db as unknown as Db);
    const national = await macroMetricsCollection(db as unknown as Db).findOne({
      _id: "ter_national",
    });
    expect(national?.economic?.laborForce?.value).toBe(34_379_828);
    expect(national?.economic?.unemploymentRate?.value).toBe(7.75);
    await db
      .collection("macroMetrics")
      .updateOne({ _id: "FDV" }, { $set: { "labourEmployment.backgroundEmployed": 123 } });
    expect((await seedTerenaLabour(db as unknown as Db)).initialized).toBe(0);
    const capital = await db.collection("macroMetrics").findOne({ _id: "FDV" });
    expect(capital?.labourEmployment).toMatchObject({ backgroundEmployed: 123 });
  });
});
