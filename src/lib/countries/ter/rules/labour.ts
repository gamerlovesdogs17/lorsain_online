import type { MacroMetricsDoc } from "@/lib/db/types/macroMetrics";
import { initializeEmployment } from "@/lib/labour/rules/employment";
import type snapshotShape from "../data/terena_provisional_economy_2028.json";

/** Candidate company jobs remain in background employment until funded companies exist. */
export function terenaOpeningLabour(snapshot: typeof snapshotShape, turn: number) {
  return snapshot.provinces.map((row) => {
    if (
      row.employed + row.unemployed !== row.laborForce ||
      row.laborForce > row.workingAgePopulation
    )
      throw new Error("Terena labor stock does not reconcile");
    const unemploymentRate = (100 * row.unemployed) / row.laborForce;
    return {
      id: row.id,
      employment: initializeEmployment(row.laborForce, unemploymentRate, undefined, turn),
      metrics: {
        "economic.laborForce": { value: row.laborForce },
        "economic.unemploymentRate": { value: unemploymentRate },
        "economic.laborParticipation": { value: (100 * row.laborForce) / row.workingAgePopulation },
        "economic.gdpGrowth": { value: snapshot.national.realGdpGrowthPercent },
      },
    };
  });
}

export function completeMacroBaseline(row: MacroMetricsDoc): boolean {
  return [
    row.economic?.unemploymentRate,
    row.economic?.medianIncome,
    row.economic?.gdpGrowth,
    row.economic?.povertyRate,
    row.economic?.costOfLiving,
    row.economic?.smallBusinessFormation,
    row.population?.populationGrowth,
    row.population?.urbanizationRate,
    row.population?.medianAge,
    row.population?.migrationRate,
  ].every((metric) => metric && Number.isFinite(metric.value));
}
