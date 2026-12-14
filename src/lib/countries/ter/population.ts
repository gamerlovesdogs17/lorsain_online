import economy from "./data/terena_provisional_economy_2028.json";
import assumptions from "./data/terena_population_assumptions_2028.json";
import { buildTerenaPopulation } from "./rules/population";

export const terenaPopulationRows = (now: Date) => buildTerenaPopulation(economy, assumptions, now);
export const terenaCensus2028 = Object.fromEntries(
  terenaPopulationRows(new Date("2028-01-01T00:00:00Z")).map((row) => [row.macro._id, row.census])
);

export const terenaCohorts2028 = Object.fromEntries(
  terenaPopulationRows(new Date("2028-01-01T00:00:00Z")).map((row) => [
    row.macro._id,
    row.demographics.ages,
  ])
);
