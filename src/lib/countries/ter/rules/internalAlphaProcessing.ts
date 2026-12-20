/**
 * Internal Alpha 1 processing is confined to an explicit isolated same-database target.
 * It allows ordinary player presence while keeping native economic and institutional guards.
 */
export const TERENA_INTERNAL_ALPHA_DATABASE =
  /^lorsain-2-dev-terena-processing-internal-alpha-[a-z0-9-]+$/;

export interface InternalAlphaProcessingFacts {
  database: string;
  expectedTurn: number;
  turn: number;
  initialized: boolean;
  preset?: string;
  countries: readonly string[];
  autonomyOff: boolean;
  turnoverOff: boolean;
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

export function internalAlphaProcessingGaps(facts: InternalAlphaProcessingFacts): string[] {
  const gaps: string[] = [];
  if (!TERENA_INTERNAL_ALPHA_DATABASE.test(facts.database))
    gaps.push("Only an isolated Internal Alpha processing target is eligible");
  if (facts.preset !== "2028-default" || !facts.initialized)
    gaps.push("Native development initialization is required");
  if (!Number.isSafeInteger(facts.turn) || facts.turn < 1 || facts.turn !== facts.expectedTurn)
    gaps.push("Internal Alpha processing requires the exact current turn");
  if (facts.countries.length !== 1 || facts.countries[0] !== "TER")
    gaps.push("The native registry must contain only TER");
  if (!facts.autonomyOff || !facts.turnoverOff || !facts.privateBankingOff)
    gaps.push("Autonomous turnover and private banking remain closed in Internal Alpha 1");
  if (!facts.conservedHouseholds)
    gaps.push("Household purchasing power must use native conserved funding");
  if (!facts.integrityEveryTurn)
    gaps.push("Every Internal Alpha turn requires native integrity checks");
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
    facts.companies !== 9 ||
    !facts.monetary
  )
    gaps.push("Native institutional, corporate or monetary records are incomplete");
  return gaps;
}
