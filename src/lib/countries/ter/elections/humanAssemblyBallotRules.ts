import type { RankedBallot } from "@/lib/elections/rules/prStv";
import { mergeRankedBallots } from "@/lib/elections/rules/prStv";

/** One human ballot carries the same weight as one synthesized resident ballot. */
export const TERENA_HUMAN_ASSEMBLY_BALLOT_WEIGHT = 1 as const;

export type TerenaAssemblyBallotRefusalStatus = 400 | 403 | 404 | 409;

export type TerenaAssemblyBallotRefusal = {
  ok: false;
  status: TerenaAssemblyBallotRefusalStatus;
  message: string;
};

export interface TerenaAssemblyVotingWindowElection {
  countryId?: string | null;
  electionType: string;
  status: string;
  startTurn?: number | null;
  endTurn?: number | null;
}

export function terenaAssemblyVotingWindow(
  election: TerenaAssemblyVotingWindowElection,
  currentTurn: number
): { open: true } | { open: false; message: string } {
  if (
    election.countryId !== "TER" ||
    (election.electionType !== "terAssembly" && election.electionType !== "special_terAssembly")
  )
    return { open: false, message: "This contest is not a Terenan Assembly election." };
  if (election.status === "upcoming")
    return { open: false, message: "Voting has not opened in this election yet." };
  if (election.status !== "active")
    return { open: false, message: "Voting in this election is closed." };
  if (!Number.isSafeInteger(currentTurn) || currentTurn < 1)
    return { open: false, message: "The current turn is unavailable." };
  if (typeof election.startTurn === "number" && currentTurn < election.startTurn)
    return { open: false, message: "Voting has not opened in this election yet." };
  if (typeof election.endTurn === "number" && currentTurn >= election.endTurn)
    return { open: false, message: "Voting in this election is closed." };
  return { open: true };
}

export function terenaAssemblyResidencyGap(input: {
  countryId?: string | null;
  homeState?: string | null;
  districtProvinceIds: readonly string[];
}): string | null {
  if (input.countryId !== "TER") return "Only Terenan residents can vote in Assembly elections.";
  if (!input.homeState || !input.districtProvinceIds.includes(input.homeState))
    return "You do not live in a province represented by this constituency.";
  return null;
}

export function validateTerenaRankedBallotPreferences(
  preferences: readonly string[],
  candidateIds: readonly string[]
): { ok: true; preferences: string[] } | { ok: false; message: string } {
  if (!Array.isArray(preferences) || preferences.length === 0)
    return { ok: false, message: "Rank at least one candidate on your ballot." };
  const allowed = new Set(candidateIds);
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of preferences) {
    if (typeof raw !== "string" || !/^[a-f\d]{24}$/i.test(raw))
      return { ok: false, message: "Each ranked choice must be a valid candidate identifier." };
    const normalized = raw.toLowerCase();
    if (!allowed.has(normalized))
      return {
        ok: false,
        message: "One of your ranked choices is not an active candidate in this election.",
      };
    if (seen.has(normalized))
      return { ok: false, message: "A candidate can appear only once on your ballot." };
    seen.add(normalized);
    cleaned.push(normalized);
  }
  return { ok: true, preferences: cleaned };
}

/**
 * Convert stored human ballots into count inputs for the active candidate
 * field. Preferences for candidates who have since left the field are skipped
 * in place; a ballot with no remaining preference is exhausted and not counted.
 */
export function terenaHumanBallotsToRankedBallots(
  stored: readonly { preferences: readonly string[] }[],
  activeCandidateIds: readonly string[]
): { ballots: RankedBallot[]; counted: number; skipped: number } {
  const allowed = new Set(activeCandidateIds);
  const ballots: RankedBallot[] = [];
  let skipped = 0;
  for (const row of stored) {
    const preferences: string[] = [];
    const seen = new Set<string>();
    for (const raw of Array.isArray(row.preferences) ? row.preferences : []) {
      if (typeof raw !== "string" || !allowed.has(raw) || seen.has(raw)) continue;
      seen.add(raw);
      preferences.push(raw);
    }
    if (preferences.length === 0) {
      skipped += 1;
      continue;
    }
    ballots.push({ preferences, weight: TERENA_HUMAN_ASSEMBLY_BALLOT_WEIGHT });
  }
  return { ballots, counted: ballots.length, skipped };
}

export function mergeTerenaAssemblyCountBallots(
  residentBallots: readonly RankedBallot[],
  storedHumanBallots: readonly { preferences: readonly string[] }[],
  activeCandidateIds: readonly string[]
): { ballots: RankedBallot[]; humanBallotsCounted: number; humanBallotsSkipped: number } {
  const human = terenaHumanBallotsToRankedBallots(storedHumanBallots, activeCandidateIds);
  return {
    ballots: mergeRankedBallots(residentBallots, human.ballots),
    humanBallotsCounted: human.counted,
    humanBallotsSkipped: human.skipped,
  };
}
