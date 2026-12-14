import { largestRemainderAllocate } from "@/lib/redistricting/budget";
import type { MacroMetricsDoc } from "@/lib/db/types/macroMetrics";
import {
  coarseGroups,
  medianAgeFromVector,
  sexRatioFromVector,
  dependencyRatio,
} from "@/lib/demographics/cohortVector";
import type economyShape from "../data/terena_provisional_economy_2028.json";
import type assumptionsShape from "../data/terena_population_assumptions_2028.json";

/** Largest remainders retain whole people across native age and sex cells. */
export function allocatePeople(total: number, weights: readonly number[]): number[] {
  if (
    !Number.isSafeInteger(total) ||
    total < 0 ||
    !weights.length ||
    weights.some((w) => !Number.isFinite(w) || w < 0) ||
    !(weights.reduce((a, b) => a + b, 0) > 0)
  )
    throw new Error("Invalid population allocation");
  return largestRemainderAllocate(total, [...weights]);
}

export function buildTerenaPopulation(
  economy: typeof economyShape,
  assumptions: typeof assumptionsShape,
  now: Date
) {
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid population timestamp");
  const proxies = assumptions.socioeconomicProxies;
  const profiles = new Map(assumptions.regions.map((r) => [r.id, r]));
  if (
    profiles.size !== 21 ||
    assumptions.regions.length !== 21 ||
    economy.provinces.some((r) => !profiles.has(r.id))
  )
    throw new Error("Population geography mismatch");
  const livingMean =
    economy.provinces.reduce(
      (s, r) => s + r.population * profiles.get(r.id)!.costOfLivingIndex,
      0
    ) / economy.national.population;
  return economy.provinces.map((row) => {
    const p = profiles.get(row.id)!;
    if (
      [p.urbanPercent, p.povertyPercent, p.youthOutsideWorkingPercent].some(
        (v) => !Number.isFinite(v) || v < 0 || v > 100
      )
    )
      throw new Error("Invalid demographic percentage");
    const outside = row.population - row.workingAgePopulation;
    const [youth, senior] = allocatePeople(outside, [
      p.youthOutsideWorkingPercent,
      100 - p.youthOutsideWorkingPercent,
    ]);
    const [young, mid, mature] = allocatePeople(
      row.workingAgePopulation,
      assumptions.workingAgeWeights
    );
    const cells: number[] = [];
    for (const [count, weights] of [
      [youth, Array(18).fill(1)],
      [young, Array(12).fill(1)],
      [mid, Array(15).fill(1)],
      [mature, Array(20).fill(1)],
      [senior, Array.from({ length: 36 }, (_, i) => Math.exp(-i / proxies.seniorTailScaleYears))],
    ] as const)
      cells.push(...allocatePeople(count, weights));
    const male = cells.map((n) => Math.floor(n / 2)),
      female = cells.map((n, i) => n - male[i]);
    const ages = { male, female },
      groups = coarseGroups(ages),
      adults = row.population - youth;
    const mv = (value: number) => ({ value });
    const urbanPeople = allocatePeople(row.population, [p.urbanPercent, 100 - p.urbanPercent])[0];
    const macro: MacroMetricsDoc = {
      _id: row.id,
      countryId: "TER",
      lastUpdated: now,
      economic: {
        unemploymentRate: mv((100 * row.unemployed) / row.laborForce),
        medianIncome: mv(row.annualMeanGrossWageTrn * assumptions.householdMedianToMeanWage),
        gdpGrowth: mv(economy.national.realGdpGrowthPercent),
        povertyRate: mv(p.povertyPercent),
        costOfLiving: mv((100 * p.costOfLivingIndex) / livingMean),
        smallBusinessFormation: mv(p.businessFormationPercent),
        laborParticipation: mv((100 * row.laborForce) / row.workingAgePopulation),
      },
      population: {
        populationGrowth: mv(p.populationGrowthPercent),
        urbanizationRate: mv((100 * urbanPeople) / row.population),
        medianAge: mv(medianAgeFromVector(ages)),
        migrationRate: mv(p.netMigrationPercent),
        sexRatio: mv(sexRatioFromVector(ages)),
        dependencyRatio: mv(dependencyRatio(ages)),
      },
    };
    const educationTertiary =
      p.urbanPercent >= proxies.urbanThresholds[0]
        ? proxies.tertiaryPercent[0]
        : p.urbanPercent >= proxies.urbanThresholds[1]
          ? proxies.tertiaryPercent[1]
          : proxies.tertiaryPercent[2];
    const lowIncome = p.povertyPercent + proxies.lowIncomePovertyMarginPoints,
      highIncome =
        p.urbanPercent >= proxies.urbanThresholds[0]
          ? proxies.highIncomePercent[0]
          : proxies.highIncomePercent[1];
    const census = {
      ethnicity: {},
      age: {
        young: (100 * groups.young) / adults,
        mid: (100 * groups.mid) / adults,
        mature: (100 * groups.mature) / adults,
        senior: (100 * groups.senior) / adults,
      },
      education: {
        primary_or_less: proxies.primaryPercent,
        secondary: 100 - proxies.primaryPercent - proxies.postSecondaryPercent - educationTertiary,
        post_secondary: proxies.postSecondaryPercent,
        tertiary: educationTertiary,
      },
      income: { low: lowIncome, middle: 100 - lowIncome - highIncome, high: highIncome },
      urbanization: { urban: p.urbanPercent, rural: 100 - p.urbanPercent },
    };
    return {
      macro,
      demographics: { _id: row.id, countryId: "TER" as const, ages, lastUpdated: now },
      census,
      urbanPeople,
    };
  });
}
