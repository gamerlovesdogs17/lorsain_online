/**
 * Seed Terena's political-legislation baseline without touching the calibrated
 * opening budget totals.
 *
 * The raw catalogue prices programmes on the shared cost engine. This seeder
 * scales each Terena budget category so the enacted baseline reproduces the
 * native calibrated category spending exactly, then stores the same scale on
 * the budget and on the projected legislation types. Future bills are priced
 * with the same scaled models, so every visible category total and the budget
 * total keep adding up.
 */
import type { AnyBulkWriteOperation, Db, Filter } from "mongodb";
import { ObjectId } from "mongodb";
import type { EnactedLaw } from "@/lib/db/types/budget";
import type { LegislationType, StatePolicyRecord } from "@/lib/db/types/legislation";
import { enactedLawsCollection } from "@/lib/db/repositories/enactedLaws";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { legislationTypesCollection } from "@/lib/db/repositories/legislationTypes";
import { statePoliciesCollection } from "@/lib/db/repositories/statePolicies";
import { statesCollection } from "@/lib/db/repositories/states";
import { baselineEnactedLawId } from "@/lib/politicalLegislation/baselineIds";
import { budgetKeyForLaw } from "@/lib/politicalLegislation/budgetKeys";
import { baselineLevelFor, getCatalog } from "@/lib/politicalLegislation/catalog";
import { computeLawCost } from "@/lib/politicalLegislation/costEngine";
import { countryFiscalBase } from "@/lib/politicalLegislation/fiscalBase";
import { projectLawToLegislationType } from "@/lib/politicalLegislation/project";
import { scaleProgramCostModel } from "@/lib/seeds/reference/rules/openingProgramCostScale";
import { terenaBudgetConfig } from "../budget";

const TER_BASELINE_BILL_ID = new ObjectId("60b15e11000000000000a001");

export interface TerenaLegislationSeedResult {
  seeded: boolean;
  policies: number;
  enacted: number;
  policiesInserted: number;
  enactedInserted: number;
  typesUpdated: number;
  scales: Record<string, number>;
}

const EMPTY_RESULT: TerenaLegislationSeedResult = {
  seeded: false,
  policies: 0,
  enacted: 0,
  policiesInserted: 0,
  enactedInserted: 0,
  typesUpdated: 0,
  scales: {},
};

export async function seedTerenaLegislationBaseline(
  db: Db,
  log: (message: string) => void = () => {},
  year = 2028
): Promise<TerenaLegislationSeedResult> {
  const region = await statesCollection(db).findOne(
    { countryId: "TER" },
    { projection: { _id: 1 } }
  );
  if (!region) return EMPTY_RESULT;

  const [budget, base] = await Promise.all([
    federalBudgetCollection(db).findOne({ _id: "TER" }),
    countryFiscalBase(db, "TER"),
  ]);
  const laws = getCatalog("TER", year).filter(
    (law) => law.kind !== "tax" && law.allowedScope !== "regional"
  );
  if (laws.length === 0) return EMPTY_RESULT;

  const now = new Date();
  const policyOps: AnyBulkWriteOperation<StatePolicyRecord>[] = [];
  const lawOps: AnyBulkWriteOperation<EnactedLaw>[] = [];
  const typeOps: AnyBulkWriteOperation<LegislationType>[] = [];
  const baseline = new Map<
    string,
    {
      rawCost: number;
      budgetKey: string;
      level: number;
      optionId: string;
      optionCostModel?: NonNullable<LegislationType["policyOptions"]>[number]["costModelV2"];
    }
  >();
  const rawByKey = new Map<string, number>();

  for (const law of laws) {
    const level = baselineLevelFor(law, year);
    const projected = projectLawToLegislationType(law);
    const option = projected.policyOptions![level];
    const rawCost =
      level > 0 && option.costModelV2
        ? computeLawCost(
            {
              name: option.name,
              description: "",
              ...option.costModelV2,
            },
            base,
            "TER",
            null
          ).cost
        : 0;
    const budgetKey = budgetKeyForLaw(law);
    if (rawCost > 0) rawByKey.set(budgetKey, (rawByKey.get(budgetKey) ?? 0) + rawCost);
    baseline.set(law.id, {
      rawCost,
      budgetKey,
      level,
      optionId: option.id,
      optionCostModel: option.costModelV2,
    });
    policyOps.push({
      updateOne: {
        filter: { scope: "national", stateId: "ter_national", legislationTypeId: law.id },
        update: {
          $setOnInsert: {
            scope: "national",
            stateId: "ter_national",
            legislationTypeId: law.id,
            economic: option.economic,
            social: option.social,
            policyOptionId: option.id,
            policyOptionIndex: level,
            effectDirection: option.effectDirection,
            updatedAt: now,
          },
        },
        upsert: true,
      },
    });
  }

  const authoredTargets = (budget?.baselineSpendingByCategory ??
    terenaBudgetConfig(now).baselineSpendingByCategory) as Record<string, number>;
  const rawTotal = [...rawByKey.values()].reduce((sum, value) => sum + value, 0);
  const targetTotal = Object.keys(rawByKey).reduce(
    (sum, key) => sum + Math.max(0, authoredTargets[key] ?? 0),
    0
  );
  const bookScale = rawTotal > 0 ? targetTotal / rawTotal : 1;
  const scales: Record<string, number> = {};
  for (const [key, raw] of rawByKey) {
    scales[key] = raw > 0 ? Math.max(0, authoredTargets[key] ?? 0) / raw : 0;
  }
  const scaleFor = (key: string) => scales[key] ?? bookScale;

  const activeFilter = {
    countryId: "TER",
    legislationTypeId: { $in: laws.map((law) => law.id) },
    $or: [{ repealedAt: { $exists: false } }, { repealedAt: null }],
  } as Filter<EnactedLaw>;
  const activeLaws = await enactedLawsCollection(db)
    .find(activeFilter, { projection: { _id: 1, legislationTypeId: 1 } })
    .toArray();
  const activeIdByType = new Map(
    activeLaws.map((row) => [row.legislationTypeId, String(row._id)] as const)
  );

  for (const law of laws) {
    const entry = baseline.get(law.id)!;
    const projected = projectLawToLegislationType(law);
    const scale = scaleFor(entry.budgetKey);
    const baselineId = baselineEnactedLawId(law.id);
    const activeId = activeIdByType.get(law.id);
    if (
      entry.level > 0 &&
      entry.optionCostModel &&
      (activeId == null || activeId === String(baselineId))
    ) {
      const costModelV2 = scaleProgramCostModel(entry.optionCostModel, scale);
      lawOps.push({
        updateOne: {
          filter: { _id: baselineId },
          update: {
            $setOnInsert: {
              billId: TER_BASELINE_BILL_ID,
              legislationTypeId: law.id,
              title: law.title,
              scope: "national",
              countryId: "TER",
              budgetCost: 0,
              costModelV2,
              policyOptionIndex: entry.level,
              budgetCategory: entry.budgetKey,
              enactedAt: now,
              enactedYear: year,
            },
          },
          upsert: true,
        },
      });
    }
    typeOps.push({
      updateOne: {
        filter: { _id: law.id },
        update: {
          $set: {
            policyOptions: projected.policyOptions!.map((option) => ({
              ...option,
              ...(option.costModelV2
                ? { costModelV2: scaleProgramCostModel(option.costModelV2, scale) }
                : {}),
            })),
          },
        },
      },
    });
  }

  if (budget) {
    await federalBudgetCollection(db).updateOne(
      { _id: "TER" },
      {
        $set: {
          programCostScaleBaseline: bookScale,
          programCostScaleByCategoryBaseline: scales,
          updatedAt: now,
        },
      }
    );
  }
  const policyResult = policyOps.length
    ? await statePoliciesCollection<StatePolicyRecord>(db).bulkWrite(policyOps)
    : null;
  const lawResult = lawOps.length ? await enactedLawsCollection(db).bulkWrite(lawOps) : null;
  const typeResult = typeOps.length
    ? await legislationTypesCollection<LegislationType>(db).bulkWrite(typeOps)
    : null;

  const result: TerenaLegislationSeedResult = {
    seeded: true,
    policies: policyOps.length,
    enacted: lawOps.length,
    policiesInserted: policyResult?.upsertedCount ?? 0,
    enactedInserted: lawResult?.upsertedCount ?? 0,
    typesUpdated: typeResult?.modifiedCount ?? 0,
    scales,
  };
  log(
    `Ensured Terena political legislation baseline: ${result.policies} policy records ` +
      `(${result.policiesInserted} new), ${result.enacted} baseline laws ` +
      `(${result.enactedInserted} new), category scales ` +
      Object.entries(scales)
        .map(([key, value]) => `${key}=${value.toFixed(4)}`)
        .join(", ")
  );
  return result;
}
