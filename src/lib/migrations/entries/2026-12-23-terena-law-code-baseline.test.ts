import { describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { getProjectedPoliticalLegislationTypes } from "@/lib/admin/seed/seedPoliticalLegislation";
import { buildNationalBudgetSeed } from "@/lib/seeds/reference/budgets";
import { terenaBudgetConfig } from "@/lib/countries/ter/budget";
import { migration } from "./2026-12-23-terena-law-code-baseline";

async function legacyTerenaWorld() {
  const db = createInMemoryDb() as unknown as Db;
  await db.collection("states").insertOne({
    _id: "TER-P1" as never,
    countryId: "TER",
    gdp: 3_240_000,
    population: 72_000_000,
  });
  await db.collection("federalBudget").insertOne({
    ...buildNationalBudgetSeed(terenaBudgetConfig(new Date("2028-01-01T00:00:00Z"))),
  } as never);
  await db.collection("gameState").insertOne({ _id: "current" as never, currentYear: 2028 });
  return db;
}

const projected = getProjectedPoliticalLegislationTypes().filter(
  (type) => type.countryScope === "ter"
);
const projectedIds = [...new Set(projected.map((type) => type._id))];

describe("2026-12-23-terena-law-code-baseline migration", () => {
  it("installs the Terena law book once and is a no-op on later runs", async () => {
    const db = await legacyTerenaWorld();
    const first = await migration.execute(db, { dryRun: true });
    expect(first.notes?.join(" ")).toContain("Would seed");
    expect(await db.collection("legislationTypes").countDocuments({})).toBe(0);

    const result = await migration.execute(db, { dryRun: false });
    expect(result.documentsInserted).toBeGreaterThan(0);
    const types = await db
      .collection("legislationTypes")
      .find({ _id: { $in: projectedIds as never } })
      .toArray();
    expect(types.length).toBe(projectedIds.length);
    expect(types.length).toBeGreaterThan(100);
    expect(await db.collection("statePolicies").countDocuments({})).toBeGreaterThan(90);
    expect(await db.collection("enactedLaws").countDocuments({})).toBeGreaterThan(50);
    const budget = (await db.collection("federalBudget").findOne({ _id: "TER" as never })) as {
      programCostScaleByCategoryBaseline?: Record<string, number>;
    } | null;
    expect(Object.keys(budget?.programCostScaleByCategoryBaseline ?? {}).length).toBeGreaterThan(0);

    const second = await migration.execute(db, { dryRun: false });
    expect(second.documentsInserted).toBeUndefined();
    expect(second.notes?.join(" ")).toContain("already present");
  });

  it("skips worlds without a Terena state record", async () => {
    const db = createInMemoryDb() as unknown as Db;
    const result = await migration.execute(db, { dryRun: false });
    expect(result.notes?.join(" ")).toContain("No Terena state record");
  });
});
