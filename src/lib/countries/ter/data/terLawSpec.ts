/**
 * Builders for Terena's authored substantive legislation catalogue.
 *
 * Terena's book follows the shared political-legislation shape (63 primary
 * subjects, a secondary pool, tax sliders) so the existing projection, cost
 * engine, bill provisions and enactment records apply without a parallel
 * engine. Fiscal fractions are authored relative to the calibrated opening;
 * the Terena baseline seeder rescales them by budget category so day one
 * reproduces the native opening totals exactly.
 */

import type { LawLevel, PoliticalLaw } from "@/lib/politicalLegislation/types";
import type { SeedTaxType } from "@/lib/politicalLegislation/seedTaxRates";
import type { PoliticalMetricCategoryId, PoliticalMetricId } from "@/lib/politicalMetrics/types";

export type TerLevelTuple = readonly [name: string, description: string];

export interface TerProgramSpec {
  slug: string;
  title: string;
  description: string;
  category: PoliticalMetricCategoryId;
  baselineLevel: 0 | 1 | 2 | 3 | 4;
  /** Raw annual cost share of GDP at level two. Scaled to the opening budget. */
  unitCost: number;
  /** Target metrics for a secondary law, in priority order. */
  metrics?: readonly PoliticalMetricId[];
  levels: readonly [TerLevelTuple, TerLevelTuple, TerLevelTuple, TerLevelTuple, TerLevelTuple];
  /** Revenue appears only above the baseline level so day-one receipts stay fixed. */
  revenueFromLevel?: 1 | 2 | 3 | 4;
  revenueFraction?: number;
  budgetKeyOverride?: string;
}

const COST_CURVE = [0, 0.4, 1, 1.75, 2.7] as const;
const SECONDARY_WEIGHTS = [0.5, 0.4, 0.35, 0.3, 0.3] as const;

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function buildLevels(spec: TerProgramSpec): [LawLevel, LawLevel, LawLevel, LawLevel, LawLevel] {
  return spec.levels.map(([name, description], index) => {
    if (index === 0) return { name, description };
    const level: LawLevel = {
      name,
      description,
      gdpCostFraction: round6(spec.unitCost * COST_CURVE[index]),
    };
    if (
      spec.revenueFromLevel !== undefined &&
      spec.revenueFraction !== undefined &&
      index >= spec.revenueFromLevel &&
      index > spec.baselineLevel
    ) {
      level.gdpRevenueFraction = round6(spec.revenueFraction * (index === 4 ? 1.5 : 1));
    }
    return level;
  }) as [LawLevel, LawLevel, LawLevel, LawLevel, LawLevel];
}

export function buildPrimaryLaw(
  category: PoliticalMetricCategoryId,
  spec: TerProgramSpec
): PoliticalLaw {
  const metricId = `${category}.${spec.slug}` as PoliticalMetricId;
  return {
    id: `ter.${metricId}.primary`,
    countryId: "TER",
    kind: "primary",
    targets: [{ metricId, weight: 1 }],
    title: spec.title,
    description: spec.description,
    category,
    allowedScope: "national",
    window: { from: 2028 },
    baselineLevel: spec.baselineLevel,
    levels: buildLevels(spec),
    ...(spec.budgetKeyOverride ? { budgetKeyOverride: spec.budgetKeyOverride } : {}),
  };
}

export function buildSecondaryLaw(spec: TerProgramSpec): PoliticalLaw {
  const metrics = spec.metrics ?? [];
  if (metrics.length < 2 || metrics.length > 5) {
    throw new Error(`Terena secondary law ${spec.slug} needs two to five target metrics`);
  }
  return {
    id: `ter.sec.${spec.slug}`,
    countryId: "TER",
    kind: "secondary",
    targets: metrics.map((metricId, index) => ({
      metricId,
      weight: SECONDARY_WEIGHTS[index] ?? 0.3,
    })),
    title: spec.title,
    description: spec.description,
    category: spec.category,
    allowedScope: "national",
    window: { from: 2028 },
    baselineLevel: spec.baselineLevel,
    levels: buildLevels(spec),
    ...(spec.budgetKeyOverride ? { budgetKeyOverride: spec.budgetKeyOverride } : {}),
  } as PoliticalLaw;
}

export interface TerTaxSpec {
  slug: string;
  title: string;
  description: string;
  taxType: SeedTaxType;
  minRate: number;
  maxRate: number;
  step: number;
  baselineRate: number;
  waypoints: readonly (readonly [rate: number, label: string])[];
}

export function buildTaxLaw(spec: TerTaxSpec): PoliticalLaw {
  return {
    id: `ter.tax.${spec.slug}`,
    countryId: "TER",
    kind: "tax",
    targets: [],
    taxPolicy: {
      scope: "federal",
      taxType: spec.taxType,
      minRate: spec.minRate,
      maxRate: spec.maxRate,
      step: spec.step,
      baselineRate: spec.baselineRate,
      waypoints: spec.waypoints.map(([rate, label]) => ({ rate, label })),
    },
    title: spec.title,
    description: spec.description,
    category: "economy",
    allowedScope: "national",
    window: { from: 2028 },
  };
}
