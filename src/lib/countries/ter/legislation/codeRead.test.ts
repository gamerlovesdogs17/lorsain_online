import { describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { getProjectedPoliticalLegislationTypes } from "@/lib/admin/seed/seedPoliticalLegislation";
import { buildNationalBudgetSeed } from "@/lib/seeds/reference/budgets";
import { getCatalog } from "@/lib/politicalLegislation/catalog";
import { recordEnactedLaw } from "@/lib/budget/enactedLaws";
import { terenaBudgetConfig } from "../budget";
import { seedTerenaLegislationBaseline } from "./seedBaseline";
import { readTerenaCode, terenaMetricLabel } from "./codeRead";

const NOW = new Date("2028-01-01T00:00:00Z");

async function seededFixture() {
  const memory = createInMemoryDb();
  await memory.collection("states").insertOne({
    _id: "TER-P1" as never,
    countryId: "TER",
    gdp: 3_240_000,
    population: 72_000_000,
  } as never);
  const budget = buildNationalBudgetSeed(terenaBudgetConfig(NOW));
  await memory.collection("federalBudget").insertOne({ ...budget } as never);
  const projected = getProjectedPoliticalLegislationTypes().filter(
    (type) => type.countryScope === "ter"
  );
  await memory.collection("legislationTypes").insertMany(projected as never[]);
  return { db: memory as unknown as Db, memory };
}

describe("readTerenaCode", () => {
  it("lists the full catalogue by policy area with baseline law in a fresh world", async () => {
    const memory = createInMemoryDb();
    const db = memory as unknown as Db;
    const data = await readTerenaCode(db, { year: 2028 });

    const catalogue = getCatalog("TER", 2028);
    expect(data.totalLaws).toBe(catalogue.length);
    expect(data.taxLaws).toBe(catalogue.filter((law) => law.kind === "tax").length);
    expect(data.programLaws).toBe(data.totalLaws - data.taxLaws);
    expect(data.seeded).toBe(false);
    expect(data.areas).toHaveLength(9);
    expect(data.areas.reduce((sum, area) => sum + area.count, 0)).toBe(catalogue.length);
    expect(data.areas.every((area) => area.laws.length === area.count)).toBe(true);
    expect(data.areas.map((area) => area.name)).toContain("Health and social protection");

    const health = data.areas
      .flatMap((area) => area.laws)
      .find((law) => law.id === "ter.health.universalCare.primary");
    expect(health).toBeTruthy();
    expect(health!.alternativeCount).toBe(4);
    expect(health!.options).toHaveLength(5);
    expect(health!.currentOptionIndex).toBe(health!.baselineLevel);
    expect(health!.currentOptionName).toBe(health!.options[health!.baselineLevel].name);
    expect(health!.options[health!.baselineLevel].isCurrent).toBe(true);
    expect(health!.targets.length).toBeGreaterThan(0);
    expect(health!.targets[0].pointsPerLevel).toBeGreaterThan(0);

    const tax = data.areas.flatMap((area) => area.laws).find((law) => law.kind === "tax");
    expect(tax?.tax).toBeTruthy();
    expect(tax?.currentOptionName).toBe(`${tax!.tax!.baselineRate}%`);
  });

  it("reflects seeded law, amendments, bill titles and live tax rates", async () => {
    const { db } = await seededFixture();
    await seedTerenaLegislationBaseline(db, vi.fn(), 2028);

    const lawId = "ter.health.universalCare.primary";
    const stored = (await db.collection("legislationTypes").findOne({ _id: lawId } as never)) as {
      policyOptions?: Array<Record<string, unknown>>;
    } | null;
    const bill = {
      _id: new ObjectId(),
      title: "Universal Health Coverage Expansion Act",
      countryId: "TER",
    };
    await db.collection("bills").insertOne({ ...bill } as never);
    await recordEnactedLaw(db, bill as never, stored as never, 2028, "national", undefined, {
      id: "l4",
      name: "Single Public Plan",
      effectDirection: 1,
      ...stored!.policyOptions![4],
    } as never);
    const taxLaw = getCatalog("TER", 2028).find((law) => law.kind === "tax")!;
    const taxType = taxLaw.taxPolicy!.taxType;
    await db
      .collection("federalBudget")
      .updateOne({ _id: "TER" } as never, { $set: { [`taxRates.${taxType}`]: 31 } });

    const data = await readTerenaCode(db, { year: 2028 });
    expect(data.seeded).toBe(true);
    expect(data.enactedRecords).toBeGreaterThan(0);
    expect(data.changedLaws).toBeGreaterThanOrEqual(2);

    const law = data.areas.flatMap((area) => area.laws).find((row) => row.id === lawId)!;
    expect(law.currentOptionIndex).toBe(4);
    expect(law.currentOptionName).toBe("Single Public Plan");
    expect(law.changedFromBaseline).toBe(law.baselineLevel !== 4);
    expect(law.options[4].isCurrent).toBe(true);
    expect(law.history[0].title).toBe("Universal Health Coverage Expansion Act");
    expect(law.history[0].billId).toBe(bill._id.toHexString());
    expect(law.history[0].billTitle).toBe("Universal Health Coverage Expansion Act");
    expect(law.history[0].billExists).toBe(true);
    expect(
      law.history.some((entry) => entry.billTitle === null && entry.billExists === false)
    ).toBe(true);
    expect(law.history[0].isActive).toBe(true);
    expect(law.history.some((entry) => entry.isActive === false && entry.repealedAt)).toBe(true);

    const tax = data.areas.flatMap((area) => area.laws).find((row) => row.id === taxLaw.id)!;
    expect(tax.tax?.currentRate).toBe(31);
    expect(tax.currentOptionName).toBe("31%");
    expect(tax.changedFromBaseline).toBe(true);
  });

  it("keeps the active law authoritative when older than the history window", async () => {
    const { db } = await seededFixture();
    await seedTerenaLegislationBaseline(db, vi.fn(), 2028);
    const lawId = "ter.health.universalCare.primary";
    await db.collection("enactedLaws").deleteMany({ legislationTypeId: lawId });
    await db
      .collection("enactedLaws")
      .updateMany(
        { legislationTypeId: { $ne: lawId } },
        { $set: { repealedAt: new Date("2028-06-01T00:00:00Z") } }
      );
    await db.collection("enactedLaws").insertOne({
      _id: new ObjectId(),
      billId: new ObjectId(),
      legislationTypeId: lawId,
      title: "Old Health Coverage Act",
      scope: "national",
      countryId: "TER",
      policyOptionIndex: 2,
      enactedAt: new Date("2020-01-01T00:00:00Z"),
      enactedYear: 2020,
    } as never);
    const repealed = Array.from({ length: 505 }, (_, index) => ({
      _id: new ObjectId(),
      billId: new ObjectId(),
      legislationTypeId: lawId,
      title: `Interim Health Act ${index}`,
      scope: "national",
      countryId: "TER",
      policyOptionIndex: index % 5,
      enactedAt: new Date("2028-05-01T00:00:00Z"),
      enactedYear: 2028,
      repealedAt: new Date("2028-05-02T00:00:00Z"),
    }));
    await db.collection("enactedLaws").insertMany(repealed as never[]);

    const data = await readTerenaCode(db, { year: 2028 });
    const law = data.areas.flatMap((area) => area.laws).find((row) => row.id === lawId)!;
    expect(law.currentOptionIndex).toBe(2);
    expect(law.options[2].isCurrent).toBe(true);
    expect(law.history[0].title).toBe("Old Health Coverage Act");
    expect(law.history[0].isActive).toBe(true);
  });

  it("turns metric ids into readable labels", () => {
    expect(terenaMetricLabel("economy.workerSecurity")).toBe("Worker security");
    expect(terenaMetricLabel("health.lifeExpectancy")).toBe("Life expectancy");
  });
});
