import type { Db, Filter } from "mongodb";
import { ObjectId } from "mongodb";
import { billsCollection } from "@/lib/db/repositories/bills";
import { enactedLawsCollection } from "@/lib/db/repositories/enactedLaws";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { legislationTypesCollection } from "@/lib/db/repositories/legislationTypes";
import { statePoliciesCollection } from "@/lib/db/repositories/statePolicies";
import type { EnactedLaw } from "@/lib/db/types/budget";
import type {
  LegislationPolicyOption,
  LegislationType,
  StatePolicyRecord,
} from "@/lib/db/types/legislation";
import { baselineLevelFor, getCatalog } from "@/lib/politicalLegislation/catalog";
import { PRIMARY_POINTS_PER_LEVEL } from "@/lib/politicalLegislation/dynamics";
import { projectLawToLegislationType } from "@/lib/politicalLegislation/project";
import type { PoliticalLaw } from "@/lib/politicalLegislation/types";
import {
  POLITICAL_METRIC_CATEGORIES,
  type PoliticalMetricCategoryId,
} from "@/lib/politicalMetrics/types";

const TER_AREA_NAMES: Record<PoliticalMetricCategoryId, string> = {
  economy: "Economy and labour",
  education: "Education and skills",
  health: "Health and social protection",
  infrastructure: "Infrastructure, housing and connectivity",
  order: "Public order and justice",
  environment: "Environment, energy and resources",
  society: "Society and demography",
  governance: "Governance, rights and information",
  defense: "Defence and foreign affairs",
};

export interface TerenaCodeOption {
  index: number;
  id: string;
  name: string;
  description: string;
  costSharePct: number | null;
  revenueSharePct: number | null;
  effectDirection: number;
  isCurrent: boolean;
  isBaseline: boolean;
}

export interface TerenaCodeHistoryEntry {
  title: string;
  enactedYear: number | null;
  enactedAt: string | null;
  repealedAt: string | null;
  optionName: string | null;
  billId: string | null;
  billTitle: string | null;
  billExists: boolean;
  isActive: boolean;
}

export interface TerenaCodeTarget {
  metricId: string;
  label: string;
  weight: number;
  pointsPerLevel: number;
}

export interface TerenaCodeTax {
  taxType: string;
  minRate: number;
  maxRate: number;
  step: number;
  baselineRate: number;
  currentRate: number;
  waypoints: Array<{ rate: number; label: string }>;
}

export interface TerenaCodeLaw {
  id: string;
  title: string;
  description: string;
  kind: PoliticalLaw["kind"];
  areaId: PoliticalMetricCategoryId;
  areaName: string;
  currentOptionName: string;
  currentOptionIndex: number;
  baselineLevel: number;
  changedFromBaseline: boolean;
  alternativeCount: number;
  options: TerenaCodeOption[];
  targets: TerenaCodeTarget[];
  history: TerenaCodeHistoryEntry[];
  tax: TerenaCodeTax | null;
}

export interface TerenaCodeArea {
  id: PoliticalMetricCategoryId;
  name: string;
  count: number;
  laws: TerenaCodeLaw[];
}

export interface TerenaCodeRead {
  areas: TerenaCodeArea[];
  totalLaws: number;
  programLaws: number;
  taxLaws: number;
  changedLaws: number;
  enactedRecords: number;
  seeded: boolean;
  lastUpdatedAt: string | null;
}

/** Short, country-neutral label for a policy metric target. */
export function terenaMetricLabel(metricId: string): string {
  const slug = metricId.split(".").pop() ?? metricId;
  const words = slug
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function optionDescription(option: LegislationPolicyOption): string {
  return option.explanation ?? "";
}

function pctFromFraction(value: number | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value === 0) return null;
  return Math.round(value * 10000) / 100;
}

function iso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  return null;
}

function toObjectIdList(ids: string[]): ObjectId[] {
  return ids.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
}

/**
 * Read Terena's enacted law book. Uses seeded legislation types and records
 * when they exist and falls back to the catalogue baseline in a fresh world.
 */
export async function readTerenaCode(
  db: Db,
  input: { year?: number; now?: Date } = {}
): Promise<TerenaCodeRead> {
  const year = input.year ?? 2028;
  const laws = getCatalog("TER", year);
  const ids = laws.map((law) => law.id);

  const [typeDocs, policyDocs, lawDocs, activeDocs, enactedCount, budget] = await Promise.all([
    legislationTypesCollection(db)
      .find({ _id: { $in: ids } })
      .toArray()
      .catch(() => [] as LegislationType[]),
    statePoliciesCollection(db)
      .find({ scope: "national", stateId: "ter_national", legislationTypeId: { $in: ids } })
      .toArray()
      .catch(() => [] as StatePolicyRecord[]),
    enactedLawsCollection(db)
      .find({ countryId: "TER", legislationTypeId: { $in: ids } })
      .sort({ enactedYear: -1, enactedAt: -1 })
      .limit(500)
      .toArray()
      .catch(() => [] as EnactedLaw[]),
    // Current law is read separately so an old active record outside the
    // history window still decides the law in force.
    enactedLawsCollection(db)
      .find({
        countryId: "TER",
        legislationTypeId: { $in: ids },
        $or: [{ repealedAt: { $exists: false } }, { repealedAt: null }],
      } as Filter<EnactedLaw>)
      .sort({ enactedYear: -1, enactedAt: -1 })
      .toArray()
      .catch(() => [] as EnactedLaw[]),
    enactedLawsCollection(db)
      .countDocuments({ countryId: "TER", legislationTypeId: { $in: ids } })
      .catch(() => 0),
    federalBudgetCollection(db)
      .findOne({ _id: "TER" })
      .catch(() => null),
  ]);

  const typeById = new Map(typeDocs.map((doc) => [doc._id, doc] as const));
  const activeById = new Map(
    activeDocs.map((record) => [record.legislationTypeId, record] as const)
  );
  const historyById = new Map<string, EnactedLaw[]>();
  const seenHistoryIds = new Set<string>();
  const allHistoryDocs: EnactedLaw[] = [];
  for (const record of [...lawDocs, ...activeDocs]) {
    const recordId = String(record._id);
    if (seenHistoryIds.has(recordId)) continue;
    seenHistoryIds.add(recordId);
    allHistoryDocs.push(record);
    const list = historyById.get(record.legislationTypeId) ?? [];
    list.push(record);
    historyById.set(record.legislationTypeId, list);
  }
  for (const list of historyById.values()) {
    list.sort((a, b) => {
      const yearDelta = (b.enactedYear ?? 0) - (a.enactedYear ?? 0);
      if (yearDelta !== 0) return yearDelta;
      return (iso(b.enactedAt) ?? "").localeCompare(iso(a.enactedAt) ?? "");
    });
  }

  const billIds = [
    ...new Set(allHistoryDocs.map((record) => record.billId?.toHexString()).filter(Boolean)),
  ];
  const objectIds = toObjectIdList(billIds as string[]);
  const bills = objectIds.length
    ? await billsCollection(db)
        .find({ _id: { $in: objectIds } })
        .project<{ _id: ObjectId; title?: string }>({ _id: 1, title: 1 })
        .toArray()
        .catch(() => [])
    : [];
  const billTitleById = new Map(
    bills.map((bill) => [bill._id.toHexString(), bill.title ?? null] as const)
  );
  const taxRates = (budget?.taxRates ?? {}) as Record<string, unknown>;

  let lastUpdated: string | null = null;
  const track = (value: unknown) => {
    const text = iso(value);
    if (text && (!lastUpdated || text > lastUpdated)) lastUpdated = text;
  };
  for (const doc of typeDocs) track((doc as { updatedAt?: unknown }).updatedAt);
  for (const doc of policyDocs) track((doc as { updatedAt?: unknown }).updatedAt);
  for (const doc of allHistoryDocs) track(doc.enactedAt);

  const areaMap = new Map<PoliticalMetricCategoryId, TerenaCodeLaw[]>();
  let programLaws = 0;
  let taxLaws = 0;
  let changedLaws = 0;

  for (const law of laws) {
    const projected = projectLawToLegislationType(law);
    const stored = typeById.get(law.id);
    const optionsSource: LegislationPolicyOption[] =
      stored?.policyOptions?.length === 5 ? stored.policyOptions : (projected.policyOptions ?? []);
    const baselineLevel = baselineLevelFor(law, year);
    const activeRecord = activeById.get(law.id);
    const currentOptionIndex =
      typeof activeRecord?.policyOptionIndex === "number"
        ? activeRecord.policyOptionIndex
        : baselineLevel;
    const boundedIndex = Math.max(0, Math.min(4, currentOptionIndex));
    const tax = law.taxPolicy
      ? (() => {
          const tp = law.taxPolicy;
          const live = taxRates[tp.taxType];
          const currentRate =
            typeof live === "number" && Number.isFinite(live) ? live : tp.baselineRate;
          return {
            taxType: tp.taxType,
            minRate: tp.minRate,
            maxRate: tp.maxRate,
            step: tp.step,
            baselineRate: tp.baselineRate,
            currentRate,
            waypoints: tp.waypoints.map((w) => ({ rate: w.rate, label: w.label })),
          };
        })()
      : null;

    const options: TerenaCodeOption[] = optionsSource.map((option, index) => {
      const model = option.costModelV2 ?? {};
      return {
        index,
        id: option.id,
        name: option.name,
        description: optionDescription(option),
        costSharePct: pctFromFraction(model.gdpCostFraction),
        revenueSharePct: pctFromFraction(model.gdpRevenueFraction),
        effectDirection: option.effectDirection ?? 0,
        isCurrent: law.kind === "tax" ? false : index === boundedIndex,
        isBaseline: index === baselineLevel,
      };
    });

    const lawHistory = historyById.get(law.id) ?? [];
    const orderedHistory = activeRecord
      ? [activeRecord, ...lawHistory.filter((r) => String(r._id) !== String(activeRecord._id))]
      : lawHistory;
    const historyEntries: TerenaCodeHistoryEntry[] = orderedHistory.slice(0, 6).map((record) => {
      const index = record.policyOptionIndex;
      const option = typeof index === "number" ? optionsSource[index] : undefined;
      const billId = record.billId?.toHexString() ?? null;
      return {
        title: record.title,
        enactedYear: typeof record.enactedYear === "number" ? record.enactedYear : null,
        enactedAt: iso(record.enactedAt),
        repealedAt: iso((record as { repealedAt?: unknown }).repealedAt),
        optionName: option?.name ?? null,
        billId,
        billTitle: billId ? (billTitleById.get(billId) ?? null) : null,
        billExists: billId ? billTitleById.has(billId) : false,
        isActive: (record as { repealedAt?: unknown }).repealedAt == null,
      };
    });

    const pointsBase = law.kind === "primary" ? PRIMARY_POINTS_PER_LEVEL : 5;
    const targets: TerenaCodeTarget[] = law.targets.map((target) => ({
      metricId: target.metricId,
      label: terenaMetricLabel(target.metricId),
      weight: target.weight,
      pointsPerLevel: Math.round(pointsBase * target.weight * 100) / 100,
    }));

    const currentOptionName = tax
      ? `${tax.currentRate}%`
      : (optionsSource[boundedIndex]?.name ?? "Repealed");
    const changedFromBaseline = tax
      ? Math.abs(tax.currentRate - tax.baselineRate) > 1e-9
      : boundedIndex !== baselineLevel;
    if (law.kind === "tax") taxLaws += 1;
    else programLaws += 1;
    if (changedFromBaseline) changedLaws += 1;

    const row: TerenaCodeLaw = {
      id: law.id,
      title: stored?.name ?? law.title,
      description: stored?.description ?? law.description,
      kind: law.kind,
      areaId: law.category,
      areaName: TER_AREA_NAMES[law.category],
      currentOptionName,
      currentOptionIndex: boundedIndex,
      baselineLevel,
      changedFromBaseline,
      alternativeCount: tax ? 0 : Math.max(0, optionsSource.length - 1),
      options,
      targets,
      history: historyEntries,
      tax,
    };
    const list = areaMap.get(law.category) ?? [];
    list.push(row);
    areaMap.set(law.category, list);
  }

  const areas: TerenaCodeArea[] = POLITICAL_METRIC_CATEGORIES.flatMap((category) => {
    const list = areaMap.get(category.id) ?? [];
    if (list.length === 0) return [];
    list.sort((a, b) => a.title.localeCompare(b.title));
    return [
      {
        id: category.id,
        name: TER_AREA_NAMES[category.id],
        count: list.length,
        laws: list,
      },
    ];
  });

  return {
    areas,
    totalLaws: laws.length,
    programLaws,
    taxLaws,
    changedLaws,
    enactedRecords: enactedCount,
    seeded: typeDocs.length > 0,
    lastUpdatedAt: lastUpdated,
  };
}
