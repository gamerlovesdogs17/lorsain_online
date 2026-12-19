/**
 * Terena opening processing is a bounded native-host qualification.
 * openingProcessingGaps keeps autonomous and player activity outside that scope.
 */
import {
  terenaFiscalContinuationGaps,
  TERENA_FISCAL_CONTINUATION_THROUGH,
  type TerenaFiscalContinuationFacts,
} from "./fiscalContinuation";

export interface OpeningProcessingFacts {
  database: string;
  expectedTurn: number;
  turn: number;
  initialized: boolean;
  preset?: string;
  countries: readonly string[];
  players: number;
  autonomyOff: boolean;
  turnoverOff: boolean;
  privateBankingOff: boolean;
  appropriationsOn: boolean;
  openingSupply: boolean;
  enactedCashSupply?: boolean;
  fiscalContinuation?: TerenaFiscalContinuationFacts;
  fundedProduction: boolean;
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
  pendingInstitutionalWork: number;
  expectedPresidentialElection: number;
  integrityEveryTurn: boolean;
  previousTurnQualified: boolean;
  conservedHouseholds: boolean;
}

export function openingProcessingGaps(facts: OpeningProcessingFacts): string[] {
  const gaps: string[] = [];
  const continuation =
    facts.fiscalContinuation && terenaFiscalContinuationGaps(facts.fiscalContinuation).length === 0;
  if (!/^lorsain-2-dev-terena-processing-[a-z0-9-]+$/.test(facts.database))
    gaps.push("Only a fresh processing-verification target is eligible");
  if (facts.preset !== "2028-default" || !facts.initialized)
    gaps.push("Native development initialization is required");
  if (
    !Number.isSafeInteger(facts.turn) ||
    facts.turn !== facts.expectedTurn ||
    facts.turn < 1 ||
    facts.turn >= (continuation ? TERENA_FISCAL_CONTINUATION_THROUGH : 13)
  )
    gaps.push(
      continuation
        ? "The qualified fiscal window ends before autumn institutional processing"
        : "The reviewed opening window is at most twelve native turns from T1"
    );
  if (facts.turn >= 13 && facts.fiscalContinuation)
    gaps.push(...terenaFiscalContinuationGaps(facts.fiscalContinuation));
  if (facts.countries.length !== 1 || facts.countries[0] !== "TER")
    gaps.push("The native registry must contain only TER");
  if (facts.players !== 0 || !facts.autonomyOff || !facts.turnoverOff)
    gaps.push("Player and autonomous lifecycle qualification are separate from this opening host");
  if (!facts.privateBankingOff) gaps.push("Private banking counterparties are not qualified");
  if (!facts.conservedHouseholds)
    gaps.push("Household purchasing power must use native conserved funding");
  if (!facts.integrityEveryTurn)
    gaps.push("Every verification turn requires native integrity checks");
  if (facts.turn > 1 && !facts.previousTurnQualified)
    gaps.push("The preceding native turn must have passing integrity without warnings");
  if (!facts.appropriationsOn || (!facts.openingSupply && !facts.enactedCashSupply))
    gaps.push(
      "Native opening legislative supply must cover the existing budget; treasury liquidity is insufficient"
    );
  if (!facts.fundedProduction || !facts.monetary || facts.companies !== 9)
    gaps.push("Native funded producer and monetary opening records are required");
  if (
    facts.regions !== 21 ||
    !Number.isSafeInteger(facts.population) ||
    (facts.turn === 1 ? facts.population !== 72_000_000 : facts.population <= 0) ||
    facts.resources !== 21 ||
    facts.energy !== 9 ||
    facts.transport !== 3
  )
    gaps.push("Native population, resource, energy and transport providers are incomplete");
  if (
    !Number.isSafeInteger(facts.expectedPresidentialElection) ||
    facts.expectedPresidentialElection < 0 ||
    facts.expectedPresidentialElection > 1
  )
    gaps.push("Only one scheduled Terena presidential lifecycle is qualified");
  if (
    facts.ministries !== 12 ||
    facts.assembly !== 420 ||
    !facts.president ||
    !facts.speaker ||
    facts.pendingInstitutionalWork !== 0
  )
    gaps.push("Institutional events require their own qualified lifecycle before processing");
  return gaps;
}
