import { describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { getProjectedPoliticalLegislationTypes } from "@/lib/admin/seed/seedPoliticalLegislation";
import { buildNationalBudgetSeed } from "@/lib/seeds/reference/budgets";
import { terenaBudgetConfig } from "@/lib/countries/ter/budget";
import { getCatalog } from "@/lib/politicalLegislation/catalog";
import { migration } from "./2026-12-23-terena-law-code-baseline";
import { migration as reconcileMigration } from "./2026-12-24-terena-law-code-reconcile";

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
  it("installs the Terena law book once and reports no work on later runs", async () => {
    const db = await legacyTerenaWorld();
    const first = await migration.execute(db, { dryRun: true });
    expect(first.notes?.join(" ")).toContain("Would install or complete");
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
    expect(second.notes?.join(" ")).toContain("already complete");
  });

  it("completes an interrupted install without overwriting player changes", async () => {
    const db = await legacyTerenaWorld();
    const lawId = "ter.health.universalCare.primary";

    // Simulate a failure after inserting only two types.
    await db.collection("legislationTypes").insertMany(projected.slice(0, 2) as never[]);

    // Simulate a player-enacted law and a changed policy level.
    const playerBillId = new ObjectId();
    const playerLawId = new ObjectId();
    await db.collection("enactedLaws").insertOne({
      _id: playerLawId,
      billId: playerBillId,
      legislationTypeId: lawId,
      title: "Universal Health Coverage Expansion Act",
      scope: "national",
      countryId: "TER",
      policyOptionIndex: 4,
      enactedAt: new Date("2028-02-01T00:00:00Z"),
      enactedYear: 2028,
    } as never);
    await db.collection("statePolicies").insertOne({
      scope: "national",
      stateId: "ter_national",
      legislationTypeId: lawId,
      policyOptionId: "l4",
      policyOptionIndex: 4,
      economic: 1,
      social: 1,
      effectDirection: 1,
      updatedAt: new Date("2028-02-01T00:00:00Z"),
    } as never);

    const result = await migration.execute(db, { dryRun: false });
    expect(result.documentsInserted).toBeGreaterThan(0);
    expect(
      await db
        .collection("legislationTypes")
        .countDocuments({ _id: { $in: projectedIds as never } })
    ).toBe(projectedIds.length);

    const policy = (await db
      .collection("statePolicies")
      .findOne({ scope: "national", stateId: "ter_national", legislationTypeId: lawId })) as {
      policyOptionIndex?: number;
    } | null;
    expect(policy?.policyOptionIndex).toBe(4);
    expect(await db.collection("statePolicies").countDocuments({})).toBeGreaterThan(90);

    const activeLaws = await db
      .collection("enactedLaws")
      .find({ legislationTypeId: lawId, repealedAt: { $exists: false } })
      .toArray();
    expect(activeLaws).toHaveLength(1);
    expect(String(activeLaws[0]?._id)).toBe(playerLawId.toHexString());
    expect(await db.collection("enactedLaws").countDocuments({})).toBeGreaterThan(50);

    // A baseline record that a player repealed stays repealed.
    const baselineId = new ObjectId();
    const otherLawId = getCatalog("TER", 2028).find(
      (law) =>
        law.kind !== "tax" &&
        law.id !== lawId &&
        (law.baselineLevel ?? 0) > 0 &&
        law.allowedScope !== "regional"
    )!.id;
    await db
      .collection("enactedLaws")
      .updateMany(
        { legislationTypeId: otherLawId },
        { $set: { repealedAt: new Date("2028-03-01T00:00:00Z") } }
      );
    await db.collection("enactedLaws").insertOne({
      _id: baselineId,
      billId: playerBillId,
      legislationTypeId: otherLawId,
      title: "Worker Protection Repeal Act",
      scope: "national",
      countryId: "TER",
      policyOptionIndex: 0,
      enactedAt: new Date("2028-03-01T00:00:00Z"),
      enactedYear: 2028,
    } as never);
    await migration.execute(db, { dryRun: false });
    const stillRepealed = await db
      .collection("enactedLaws")
      .countDocuments({ legislationTypeId: otherLawId, repealedAt: { $exists: true } });
    expect(stillRepealed).toBeGreaterThanOrEqual(1);
  });

  it("reconciles a world that has every type but skipped policies, laws and scaling", async () => {
    const db = await legacyTerenaWorld();
    await db.collection("legislationTypes").insertMany(projected as never[]);
    expect(await db.collection("statePolicies").countDocuments({})).toBe(0);
    expect(await db.collection("enactedLaws").countDocuments({})).toBe(0);

    const result = await reconcileMigration.execute(db, { dryRun: false });
    expect(result.documentsInserted).toBeGreaterThan(100);
    expect(await db.collection("statePolicies").countDocuments({})).toBeGreaterThan(90);
    expect(await db.collection("enactedLaws").countDocuments({})).toBeGreaterThan(50);
    const budget = (await db.collection("federalBudget").findOne({ _id: "TER" as never })) as {
      programCostScaleByCategoryBaseline?: Record<string, number>;
    } | null;
    expect(Object.keys(budget?.programCostScaleByCategoryBaseline ?? {}).length).toBeGreaterThan(0);
    const stored = (await db
      .collection("legislationTypes")
      .findOne({ _id: "ter.health.universalCare.primary" as never })) as {
      policyOptions?: Array<{ costModelV2?: Record<string, number> }>;
    } | null;
    expect(stored?.policyOptions?.some((option) => option.costModelV2)).toBe(true);

    const second = await reconcileMigration.execute(db, { dryRun: false });
    expect(second.documentsInserted).toBeUndefined();
    expect(second.notes?.join(" ")).toContain("already complete");
  });

  it("skips worlds without a Terena state record", async () => {
    const db = createInMemoryDb() as unknown as Db;
    const result = await migration.execute(db, { dryRun: false });
    expect(result.notes?.join(" ")).toContain("No Terena state record");
  });
});
