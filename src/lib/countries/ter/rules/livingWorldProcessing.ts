/**
 * Living World processing qualification.
 *
 * The Living World tier runs the native 2028 simulation on an exact isolated
 * loopback replica with native NPP turnover and party renewal enabled, while
 * keeping autonomy and unapproved private-banking changes closed.
 */
export const TERENA_LIVING_WORLD_DATABASE =
  /^lorsain-2-dev-terena-processing-living-world-[a-z0-9-]+$/;

export interface LivingWorldProcessingFacts {
  database: string;
  expectedTurn: number;
  turn: number;
  initialized: boolean;
  preset?: string;
  countries: readonly string[];
  autonomyOff: boolean;
  /** Terena bounded political-autonomy lane (organic NPC campaign endorsements). */
  politicalAutonomyOn: boolean;
  turnoverOn: boolean;
  partyRenewalOn: boolean;
  privateBankingOff: boolean;
  appropriationsOn: boolean;
  conservedHouseholds: boolean;
  regions: number;
  population: number;
  ministries: number;
  assembly: number;
  president: boolean;
  speaker: boolean;
  companies: number;
  monetary: boolean;
  resources: number;
  energy: number;
  transport: number;
  integrityEveryTurn: boolean;
}

export function livingWorldProcessingGaps(facts: LivingWorldProcessingFacts): string[] {
  const gaps: string[] = [];
  if (!TERENA_LIVING_WORLD_DATABASE.test(facts.database))
    gaps.push("Only an isolated Living World processing target is eligible");
  if (facts.preset !== "2028-default" || !facts.initialized)
    gaps.push("Native development initialization is required");
  if (!Number.isSafeInteger(facts.turn) || facts.turn < 1 || facts.turn !== facts.expectedTurn)
    gaps.push("Living World processing requires the exact current turn");
  if (facts.countries.length !== 1 || facts.countries[0] !== "TER")
    gaps.push("The native registry must contain only TER");
  if (!facts.autonomyOff || !facts.privateBankingOff)
    gaps.push("Autonomous strategy and private banking remain closed in the Living World tier");
  if (!facts.politicalAutonomyOn)
    gaps.push("Living World processing requires the Terena political autonomy lane");
  if (!facts.turnoverOn || !facts.partyRenewalOn)
    gaps.push("Living World processing requires native NPP turnover and party renewal");
  if (!facts.conservedHouseholds)
    gaps.push("Household purchasing power must use native conserved funding");
  if (!facts.integrityEveryTurn)
    gaps.push("Every Living World turn requires native integrity checks");
  if (!facts.appropriationsOn) gaps.push("Native appropriations authority is required");
  if (
    facts.regions !== 21 ||
    !Number.isSafeInteger(facts.population) ||
    facts.population <= 0 ||
    facts.resources !== 21 ||
    facts.energy !== 9 ||
    facts.transport !== 3
  )
    gaps.push("Native population, resource, energy and transport providers are incomplete");
  if (
    facts.ministries !== 12 ||
    facts.assembly !== 420 ||
    !facts.president ||
    !facts.speaker ||
    facts.companies < 9 ||
    !facts.monetary
  )
    gaps.push("Native institutional, corporate or monetary records are incomplete");
  return gaps;
}
