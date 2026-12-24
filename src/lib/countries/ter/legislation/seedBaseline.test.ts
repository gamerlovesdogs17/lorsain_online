import { describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { getProjectedPoliticalLegislationTypes } from "@/lib/admin/seed/seedPoliticalLegislation";
import { buildNationalBudgetSeed } from "@/lib/seeds/reference/budgets";
import { terenaBudgetConfig } from "../budget";
import { getCatalog } from "@/lib/politicalLegislation/catalog";
import { budgetKeyForLaw } from "@/lib/politicalLegislation/budgetKeys";
import { scaleProgramCostModel } from "@/lib/seeds/reference/rules/openingProgramCostScale";
import { recordEnactedLaw } from "@/lib/budget/enactedLaws";
import { seedTerenaLegislationBaseline } from "./seedBaseline";

const NOW = new Date("2028-01-01T00:00:00Z");

async function fixture() {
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
  return { db: memory as unknown as Db, memory, budget };
}

function storedLaw(db: Db, id: string) {
  return db.collection("legislationTypes").findOne({ _id: id as never }) as Promise<{
    policyOptions?: Array<{ costModelV2?: Record<string, number> }>;
  } | null>;
}

function scaledCost(fraction: number | undefined, key: string, scales: Record<string, number>) {
  if (!fraction) return 0;
  return fraction * (scales[key] ?? 1) * 3_240_000_000_000;
}

describe("Terena political legislation baseline", () => {
  it("seeds every programme law and reproduces the calibrated opening categories", async () => {
    const { db, budget } = await fixture();
    const result = await seedTerenaLegislationBaseline(db, vi.fn(), 2028);
    expect(result.seeded).toBe(true);
    const programLaws = getCatalog("TER", 2028).filter((law) => law.kind !== "tax");
    expect(result.policies).toBe(programLaws.length);
    expect(result.enacted).toBe(programLaws.filter((law) => (law.baselineLevel ?? 0) > 0).length);

    const budgetAfter = (await db.collection("federalBudget").findOne({ _id: "TER" } as never)) as {
      programCostScaleBaseline?: number;
      programCostScaleByCategoryBaseline?: Record<string, number>;
      baselineSpendingByCategory?: Record<string, number>;
    } | null;
    const scales = budgetAfter?.programCostScaleByCategoryBaseline ?? {};
    expect(Object.keys(scales).sort()).toEqual(
      Object.keys(budget.baselineSpendingByCategory ?? {}).sort()
    );

    // Every active baseline enacted record is priced with its scaled model.
    const enacted = await db.collection("enactedLaws").find({ countryId: "TER" }).toArray();
    const costByKey: Record<string, number> = {};
    for (const law of programLaws) {
      const level = law.baselineLevel ?? 0;
      if (level === 0) continue;
      const projected = getProjectedPoliticalLegislationTypes().find(
        (type) => type._id === law.id
      )!;
      const option = projected.policyOptions![level];
      const key = budgetKeyForLaw(law);
      const scale = scales[key] ?? budgetAfter?.programCostScaleBaseline ?? 1;
      const stored = await storedLaw(db, law.id);
      const storedOption = stored?.policyOptions?.[level];
      expect(storedOption?.costModelV2?.gdpCostFraction).toBeCloseTo(
        scaleProgramCostModel(option.costModelV2!, scale).gdpCostFraction ?? 0,
        9
      );
      const model = scaleProgramCostModel(option.costModelV2!, scale);
      const cost = scaledCost(model.gdpCostFraction, key, {});
      costByKey[key] = (costByKey[key] ?? 0) + cost;
    }
    for (const [key, target] of Object.entries(budget.baselineSpendingByCategory ?? {})) {
      expect(costByKey[key] ?? 0, key).toBeCloseTo(target, 2);
    }
    // Baseline records carry the scaled model for their category.
    const healthLaw = enacted.find(
      (row) => row.legislationTypeId === "ter.health.universalCare.primary"
    );
    expect(healthLaw).toBeTruthy();
    const rawHealthModel = getCatalog("TER", 2028).find(
      (law) => law.id === "ter.health.universalCare.primary"
    )!.levels![3];
    const expectedHealthFraction = scaleProgramCostModel(
      { gdpCostFraction: rawHealthModel.gdpCostFraction },
      scales.healthcare
    ).gdpCostFraction;
    expect(healthLaw?.costModelV2?.gdpCostFraction).toBeCloseTo(expectedHealthFraction!, 9);
  });

  it("handles amendment, replacement and repeal through the shared enacted-law ledger", async () => {
    const { db } = await fixture();
    await seedTerenaLegislationBaseline(db, vi.fn(), 2028);
    const lawId = "ter.health.universalCare.primary";
    const stored = await storedLaw(db, lawId);
    const lawType = (await db
      .collection("legislationTypes")
      .findOne({ _id: lawId } as never)) as never;
    const bill = {
      _id: new ObjectId(),
      title: "Universal Health Coverage Amendment Act",
      countryId: "TER",
    } as never;
    const baseOption = stored!.policyOptions![3];
    const higherOption = stored!.policyOptions![4];

    // Amendment to level 4: the prior baseline record is repealed and one new record is active.
    await recordEnactedLaw(db, bill, lawType, 2028, "national", undefined, {
      id: "l4",
      name: "Single Public Plan",
      effectDirection: 1,
      ...(higherOption as unknown as Record<string, unknown>),
    } as never);
    const activeAfterAmendment = await db
      .collection("enactedLaws")
      .find({ legislationTypeId: lawId, repealedAt: { $exists: false } })
      .toArray();
    expect(activeAfterAmendment).toHaveLength(1);
    expect(activeAfterAmendment[0]?.policyOptionIndex).toBe(4);
    expect(activeAfterAmendment[0]?.costModelV2?.gdpCostFraction).toBeGreaterThan(
      (baseOption.costModelV2 as { gdpCostFraction?: number }).gdpCostFraction ?? 0
    );

    // Repeal at level 0: the amendment is repealed and the zero-cost option is active.
    await recordEnactedLaw(
      db,
      {
        ...(bill as unknown as Record<string, unknown>),
        _id: new ObjectId(),
        title: "Public Health Coverage Repeal Act",
      } as never,
      lawType,
      2028,
      "national",
      undefined,
      {
        id: "l0",
        name: "No Public Coverage",
        effectDirection: -1,
        ...(stored!.policyOptions![0] as unknown as Record<string, unknown>),
      } as never
    );
    const activeAfterRepeal = await db
      .collection("enactedLaws")
      .find({ legislationTypeId: lawId, repealedAt: { $exists: false } })
      .toArray();
    expect(activeAfterRepeal).toHaveLength(1);
    expect(activeAfterRepeal[0]?.policyOptionIndex).toBe(0);
    expect(activeAfterRepeal[0]?.costModelV2?.gdpCostFraction ?? 0).toBe(0);
  });
});
