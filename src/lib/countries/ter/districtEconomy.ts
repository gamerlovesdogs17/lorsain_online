/**
 * District economy estimates for the Atlas.
 *
 * Terena publishes reference economy figures for its 21 regions, not for the 48
 * Assembly districts. This module derives district figures from those regional
 * figures using district population shares. Output allocations are additive:
 * each region's reference output is split in proportion to the district
 * population it claims, so district totals reconcile to regional output and to
 * the national total. Indices are population-weighted estimates, not measurements.
 * Direct district records, when supplied, take precedence over estimates.
 */
import geography from "./data/terena_geography.json";
import regionalEconomy from "./data/terena_economy_2028.json";
import provisionalEconomy from "./data/terena_provisional_economy_2028.json";

export type DistrictEconomyStatus = "estimate" | "direct" | "unavailable";

export interface DistrictEconomyProvincePart {
  provinceId: string;
  populationShare: number;
  estimatedOutputTrn: number | null;
}

export interface DistrictEconomyEstimate {
  districtId: string;
  status: DistrictEconomyStatus;
  /** Estimated annual output in TRN, allocated from the region's reference output. */
  outputTrn: number | null;
  conditionsIndex: number | null;
  employmentIndex: number | null;
  housingIndex: number | null;
  provinces: DistrictEconomyProvincePart[];
  unavailableReason?: string;
}

export interface DistrictEconomySource {
  provinces: readonly { id: string; population: number }[];
  districts: readonly {
    id: string;
    population: number;
    provinceShares: readonly { provinceId: string; share: number }[];
  }[];
  regionalIndices: Readonly<
    Record<string, { conditions?: number; employment?: number; housing?: number }>
  >;
  regionalOutput: Readonly<Record<string, number>>;
  direct?: Readonly<
    Record<
      string,
      {
        outputTrn?: number | null;
        conditionsIndex?: number | null;
        employmentIndex?: number | null;
        housingIndex?: number | null;
      }
    >
  >;
}

export interface DistrictEconomyResult {
  districts: Record<string, DistrictEconomyEstimate>;
  provinceOutputTrn: Record<string, number>;
  nationalOutputTrn: number;
  reconciles: boolean;
  maxReconciliationErrorTrn: number;
}

function finite(value: number | undefined | null): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function weightedIndex(
  parts: readonly { provinceId: string; weight: number }[],
  pick: (provinceId: string) => number | undefined
): number | null {
  let totalWeight = 0;
  let total = 0;
  for (const part of parts) {
    const value = pick(part.provinceId);
    if (!finite(value) || part.weight <= 0) continue;
    totalWeight += part.weight;
    total += value * part.weight;
  }
  return totalWeight > 0 ? total / totalWeight : null;
}

export function buildDistrictEconomy(source: DistrictEconomySource): DistrictEconomyResult {
  const provinceOutputTrn: Record<string, number> = {};
  for (const province of source.provinces) {
    const output = source.regionalOutput[province.id];
    if (finite(output) && output >= 0) provinceOutputTrn[province.id] = output;
  }
  const nationalOutputTrn = Object.values(provinceOutputTrn).reduce((sum, value) => sum + value, 0);

  const claimedByProvince = new Map<string, number>();
  for (const district of source.districts) {
    for (const part of district.provinceShares) {
      if (!finite(part.share) || part.share <= 0) continue;
      claimedByProvince.set(
        part.provinceId,
        (claimedByProvince.get(part.provinceId) ?? 0) + district.population * part.share
      );
    }
  }

  const districts: Record<string, DistrictEconomyEstimate> = {};
  let allocatedTotal = 0;
  let maxReconciliationErrorTrn = 0;
  for (const district of source.districts) {
    const parts = district.provinceShares
      .filter((part) => finite(part.share) && part.share > 0)
      .map((part) => ({
        provinceId: part.provinceId,
        share: part.share,
        weight: district.population * part.share,
      }));
    const indexParts = parts.map((part) => ({ provinceId: part.provinceId, weight: part.weight }));

    const estimatedConditions = weightedIndex(
      indexParts,
      (id) => source.regionalIndices[id]?.conditions
    );
    const estimatedEmployment = weightedIndex(
      indexParts,
      (id) => source.regionalIndices[id]?.employment
    );
    const estimatedHousing = weightedIndex(indexParts, (id) => source.regionalIndices[id]?.housing);

    let estimatedOutput: number | null = parts.length > 0 ? 0 : null;
    const provinceParts: DistrictEconomyProvincePart[] = [];
    for (const part of parts) {
      const provinceOutput = provinceOutputTrn[part.provinceId];
      const claimed = claimedByProvince.get(part.provinceId) ?? 0;
      let partOutput: number | null = null;
      if (finite(provinceOutput) && claimed > 0 && part.weight > 0) {
        partOutput = (provinceOutput * part.weight) / claimed;
        if (estimatedOutput != null) estimatedOutput += partOutput;
      } else if (estimatedOutput != null) {
        estimatedOutput = null;
      }
      provinceParts.push({
        provinceId: part.provinceId,
        populationShare: part.share,
        estimatedOutputTrn: partOutput,
      });
    }

    const direct = source.direct?.[district.id];
    let outputTrn = estimatedOutput;
    let conditionsIndex = estimatedConditions;
    let employmentIndex = estimatedEmployment;
    let housingIndex = estimatedHousing;
    let status: DistrictEconomyStatus;
    let unavailableReason: string | undefined;
    if (direct) {
      if (direct.outputTrn !== undefined) {
        outputTrn = finite(direct.outputTrn) && direct.outputTrn >= 0 ? direct.outputTrn : null;
      }
      if (direct.conditionsIndex !== undefined) {
        conditionsIndex = finite(direct.conditionsIndex) ? direct.conditionsIndex : null;
      }
      if (direct.employmentIndex !== undefined) {
        employmentIndex = finite(direct.employmentIndex) ? direct.employmentIndex : null;
      }
      if (direct.housingIndex !== undefined) {
        housingIndex = finite(direct.housingIndex) ? direct.housingIndex : null;
      }
      status = "direct";
    } else if (
      outputTrn != null ||
      conditionsIndex != null ||
      employmentIndex != null ||
      housingIndex != null
    ) {
      status = "estimate";
    } else {
      status = "unavailable";
      unavailableReason =
        parts.length === 0
          ? "No regional population share is recorded for this district."
          : "No regional economy reference covers this district.";
      outputTrn = null;
    }

    if (outputTrn != null) allocatedTotal += outputTrn;
    districts[district.id] = {
      districtId: district.id,
      status,
      outputTrn,
      conditionsIndex,
      employmentIndex,
      housingIndex,
      provinces: provinceParts,
      ...(unavailableReason ? { unavailableReason } : {}),
    };
  }

  // Regional reconciliation: districts fully claiming a region must allocate
  // exactly that region's reference output.
  for (const province of source.provinces) {
    const regionOutput = provinceOutputTrn[province.id];
    if (!finite(regionOutput)) continue;
    let allocated = 0;
    for (const estimate of Object.values(districts)) {
      if (estimate.status === "direct") continue;
      for (const part of estimate.provinces) {
        if (part.provinceId === province.id && part.estimatedOutputTrn != null) {
          allocated += part.estimatedOutputTrn;
        }
      }
    }
    maxReconciliationErrorTrn = Math.max(
      maxReconciliationErrorTrn,
      Math.abs(allocated - regionOutput)
    );
  }
  const nationalError = Math.abs(allocatedTotal - nationalOutputTrn);
  maxReconciliationErrorTrn = Math.max(maxReconciliationErrorTrn, nationalError);
  const tolerance = Math.max(1, nationalOutputTrn * 1e-9);
  return {
    districts,
    provinceOutputTrn,
    nationalOutputTrn,
    reconciles: maxReconciliationErrorTrn <= tolerance,
    maxReconciliationErrorTrn,
  };
}

export interface TerenaDistrictEconomyLiveInput {
  /** Annual regional output in TRN, keyed by province id. */
  regionalOutput?: Readonly<Record<string, number>>;
  /** Regional conditions index, keyed by province id. 100 is the opening baseline. */
  regionalConditions?: Readonly<Record<string, number>>;
}

function liveValue(map: Readonly<Record<string, number>> | undefined, id: string): number | null {
  if (!map) return null;
  const value = map[id] ?? map[id.toUpperCase()];
  return finite(value) && value >= 0 ? value : null;
}

export function buildTerenaDistrictEconomy(live?: TerenaDistrictEconomyLiveInput | null) {
  const source: DistrictEconomySource = {
    provinces: geography.provinces.map((province) => ({
      id: province.id,
      population: province.population,
    })),
    districts: geography.constituencies.map((district) => ({
      id: district.id,
      population: district.population,
      provinceShares: district.province_population_shares.map((share) => ({
        provinceId: share.province_id,
        share: share.share,
      })),
    })),
    regionalIndices: Object.fromEntries(
      regionalEconomy.provinces.map((province) => [
        province.province_id,
        {
          conditions:
            liveValue(live?.regionalConditions, province.province_id) ?? province.conditions_index,
          employment: province.employment_index,
          housing: province.housing_index,
        },
      ])
    ),
    regionalOutput: Object.fromEntries(
      provisionalEconomy.provinces.map((province) => [
        province.id,
        liveValue(live?.regionalOutput, province.id) ?? province.gdpTrnPerYear,
      ])
    ),
  };
  const result = buildDistrictEconomy(source);
  const liveApplied = Boolean(
    live &&
    (Object.keys(live.regionalOutput ?? {}).length > 0 ||
      Object.keys(live.regionalConditions ?? {}).length > 0)
  );
  return {
    ...result,
    live: liveApplied,
    asOf: regionalEconomy.as_of ?? "2028-01-01",
    outputReferenceDate: provisionalEconomy.referenceDate,
    provinceCharacters: Object.fromEntries(
      regionalEconomy.provinces.map((province) => [province.province_id, province.character ?? ""])
    ) as Record<string, string>,
  };
}

export const TER_DISTRICT_ECONOMY = buildTerenaDistrictEconomy();
