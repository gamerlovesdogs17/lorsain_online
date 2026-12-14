/**
 * Terena's opening roster uses certified results and canonical identities.
 * It is a country seed input, independent of future election resolution.
 */
import geography from "./data/terena_geography.json";
import parties from "./data/terena_parties.json";
import scenario from "./data/scenario_terena_2028.json";
import offices from "./data/terena_offices.json";
import { TER_CANONICAL_OFFICE_IDS } from "./cabinet/positions";
import { compileStartingPopulation } from "./rules/startingPopulation";

const nativeSeats = Object.fromEntries(
  Object.entries(TER_CANONICAL_OFFICE_IDS).map(([nativeId, canonicalId]) => [canonicalId, nativeId])
);
async function loadPopulation() {
  const [{ default: figures }, { default: election }] = await Promise.all([
    import("./data/terena_starting_figures.json"),
    import("./data/terena_election_assembly_2026.json"),
  ]);
  return compileStartingPopulation({
    figures: figures.figures,
    districts: election.constituencies,
    provinces: geography.provinces.map((province) => province.id),
    partyIds: parties.parties.map((party) => party.id),
    nationalPartySeats: scenario.assembly.party_seats,
    presidentId: scenario.president_id,
    speakerId: scenario.speaker_id,
    ministerSeats: Object.fromEntries(
      offices.offices
        .filter((office) => office.kind === "minister")
        .map((office) => [office.portfolio!, nativeSeats[office.id]])
    ),
  });
}

let population: ReturnType<typeof loadPopulation> | undefined;
export function loadTerenaStartingPopulation(): ReturnType<typeof loadPopulation> {
  return (population ??= loadPopulation());
}
