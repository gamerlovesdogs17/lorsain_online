/**
 * Pure Terena Assembly election certification and transition rules.
 *
 * The Assembly is a multi-member STV chamber. Each constituency elects its
 * fixed seat allocation independently; a regular cohort takes office on June 1
 * and a special remainder election fills only the vacant seat until the sitting
 * term ends. No rule here invents a winner or changes a historical count.
 */
import {
  countPrStv,
  validateRankedBallots,
  type PrStvResult,
  type RankedBallot,
} from "@/lib/elections/rules/prStv";
import { TERENA_ASSEMBLY_INCOMPATIBLE_OFFICES } from "./constitution";

export type TerenaAssemblyElectionKind = "regular" | "special";

/**
 * Terena Assembly districts are multi-member PR-STV contests. Single-winner
 * primary elimination must not withdraw co-partisan nominees before the STV
 * count; every filed candidate advances so the district count fills all seats.
 */
export function terenaAssemblyPrimaryAdvanceLimit(
  election: { countryId?: string | null; electionType?: string | null },
  candidates: number
): number | null {
  if (election.countryId !== "TER") return null;
  if (election.electionType !== "terAssembly" && election.electionType !== "special_terAssembly")
    return null;
  return Math.max(0, Math.floor(candidates));
}

export interface TerenaAssemblyMandateMetadata {
  pollDate: string;
  assumptionDate: string;
  termEnd: string;
  cycle: number;
}

export interface TerenaAssemblyCertifiedWinner {
  candidateId: string;
  identity: string;
  party: string;
  isNPP: boolean;
  nppId?: string;
  characterId?: string;
  constituencyId: string;
}

export interface TerenaAssemblyCertificationRecord {
  countDigest: string;
  at: Date;
  turn: number;
  seatsFilled: number;
  vacancies: number;
  winners: TerenaAssemblyCertifiedWinner[];
  assumedAt?: Date;
  assumedTurn?: number;
  assumedCount?: number;
}

export function terenaAssemblyElectionKind(
  electionType: string
): TerenaAssemblyElectionKind | null {
  if (electionType === "terAssembly") return "regular";
  if (electionType === "special_terAssembly") return "special";
  return null;
}

export function mustUseTerenaAssemblyLifecycle(election: {
  countryId?: string;
  electionType: string;
}): boolean {
  return election.countryId === "TER" && terenaAssemblyElectionKind(election.electionType) !== null;
}

export function terenaAssemblyCandidateEligibility(input: {
  activeDuties: readonly string[];
  suspended?: boolean;
  retired?: boolean;
  heldConstituencyId?: string | null;
  targetConstituencyId: string;
  electionKind?: TerenaAssemblyElectionKind;
}): { eligible: boolean; gaps: string[] } {
  const gaps: string[] = [];
  if (input.retired) gaps.push("A retired political identity cannot assume an Assembly mandate");
  if (input.suspended)
    gaps.push("Executives duties temporarily suspend Assembly authority and must end first");
  if (
    input.activeDuties.some((duty) =>
      (TERENA_ASSEMBLY_INCOMPATIBLE_OFFICES as readonly string[]).includes(duty)
    )
  )
    gaps.push(
      "An incompatible national or judicial office must end before an Assembly mandate begins"
    );
  if (input.heldConstituencyId) {
    if (input.electionKind === "special")
      gaps.push("A sitting member cannot contest a by-election while holding an Assembly seat");
    else if (input.heldConstituencyId !== input.targetConstituencyId)
      gaps.push("A sitting member must vacate their current district before representing another");
  }
  return { eligible: gaps.length === 0, gaps };
}

export function terenaAssemblyDistrictCount(input: {
  candidateIds: readonly string[];
  seatCount: number;
  rankedBallots: readonly RankedBallot[] | undefined;
  firstPreferences: Readonly<Record<string, number>>;
}): {
  count: PrStvResult | null;
  winners: string[];
  seatsToFill: number;
  vacancies: number;
} {
  if (!Number.isSafeInteger(input.seatCount) || input.seatCount < 1)
    throw new Error("Assembly district requires a positive seat allocation");
  if (new Set(input.candidateIds).size !== input.candidateIds.length)
    throw new Error("Assembly ballot candidate identities must be distinct");
  if (input.candidateIds.length === 0)
    return { count: null, winners: [], seatsToFill: 0, vacancies: input.seatCount };
  validateRankedBallots(input.rankedBallots, input.firstPreferences);
  const seatsToFill = Math.min(input.seatCount, input.candidateIds.length);
  const count = countPrStv(input.candidateIds, seatsToFill, input.rankedBallots);
  return {
    count,
    winners: count.elected,
    seatsToFill,
    vacancies: Math.max(0, input.seatCount - count.elected.length),
  };
}

/** A special winner serves only the remainder of the sitting term. */
export function terenaAssemblySpecialRemainderTerm(input: {
  termEnd: string;
  assumptionDate: string;
  cycle: number;
}): TerenaAssemblyMandateMetadata {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.termEnd) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.assumptionDate)
  )
    throw new Error("Invalid special Assembly mandate dates");
  if (input.assumptionDate >= input.termEnd)
    throw new Error("A special Assembly mandate must end before the sitting term ends");
  return {
    pollDate: input.assumptionDate,
    assumptionDate: input.assumptionDate,
    termEnd: input.termEnd,
    cycle: input.cycle,
  };
}
