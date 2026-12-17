/**
 * Terena development initialization consumes the country's authored opening data.
 * assertTerenaDevelopmentRoster compiles certified identities before bootstrap writes.
 */
import { TER_GEOGRAPHY } from "./geography";
import { terenaPopulationRows } from "./population";
import { getTerModelForYear } from "./layer1Model";
import { prepareProvisionalTerenaEconomy } from "./provisionalEconomy";
import { terenaBudgetConfig } from "./budget";
import { TER_CABINET_POSITIONS } from "./cabinet/positions";
import geography from "./data/terena_geography.json";
import offices from "./data/terena_offices.json";
import { loadTerenaStartingPopulation } from "./startingPopulation";
import corporations from "./data/terena_corporate_opening_2028.json";
import monetary from "./data/terena_monetary_opening_2028.json";
import production from "./data/terena_producer_opening_2028.json";
import { terenaInitialInfrastructure } from "./initialInfrastructure";

/** Coverage names the exact existing inputs consumed by the country seed. */
export function terenaDevelopmentDatasets(): {
  regions: (typeof TER_GEOGRAPHY.regionBundles)[string];
  population: ReturnType<typeof terenaPopulationRows>;
  electorate: ReturnType<typeof getTerModelForYear>;
  economy: ReturnType<typeof prepareProvisionalTerenaEconomy>;
  budget: ReturnType<typeof terenaBudgetConfig>;
  offices: typeof offices.offices;
  assembly: readonly { seats: number }[];
  cabinet: typeof TER_CABINET_POSITIONS;
  corporations: typeof corporations;
  monetary: typeof monetary;
  production: typeof production;
  infrastructure: ReturnType<typeof terenaInitialInfrastructure>;
} {
  const at = new Date("2028-01-01T00:00:00Z");
  return {
    regions: TER_GEOGRAPHY.regionBundles["2028-default"],
    population: terenaPopulationRows(at),
    electorate: getTerModelForYear(2028),
    economy: prepareProvisionalTerenaEconomy(),
    budget: terenaBudgetConfig(at),
    offices: offices.offices,
    assembly: geography.constituencies,
    cabinet: TER_CABINET_POSITIONS,
    corporations,
    monetary,
    production,
    infrastructure: terenaInitialInfrastructure(),
  };
}

/** Compile the exact certified roster before any native bootstrap writes. */
export async function assertTerenaDevelopmentRoster(): Promise<void> {
  const roster = await loadTerenaStartingPopulation();
  if (
    roster.people.length !== 530 ||
    roster.assemblySeats !== 420 ||
    roster.ministries.length !== 12
  )
    throw new Error("Canonical development roster does not reconcile");
}
