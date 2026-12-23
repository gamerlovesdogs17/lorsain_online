import type { TerenaLeadershipOffice, TerenaWhipRecommendationChoice } from "./types";

export const TERENA_LEADERSHIP_NOMINATION_TURNS = 2;
export const TERENA_LEADERSHIP_VOTING_TURNS = 2;
export const TERENA_LEADERSHIP_RUNOFF_TURNS = 2;
export const TERENA_LEADERSHIP_MAX_QUORUM_EXTENSIONS = 1;
export const TERENA_LEADERSHIP_CHALLENGE_MIN_TURNS = 6;
export const TERENA_LEADERSHIP_CHALLENGE_SHARE = 0.2;

export const TERENA_LEADERSHIP_OFFICES: readonly TerenaLeadershipOffice[] = [
  "floorLeader",
  "whip",
] as const;

export interface TerenaLeadershipDelegationMember {
  identity: string;
  name: string;
  party: string;
  partyName: string;
  isNPP: boolean;
  nppId: string | null;
  characterId: string | null;
  memberOfficeId: string;
  constituencyId: string | null;
  seatsHeld: number;
  suspended: boolean;
  retired: boolean;
}

export function terenaLeadershipElectionTiming(openedTurn: number): {
  nominationEndsTurn: number;
  votingEndsTurn: number;
} {
  const base = Number.isSafeInteger(openedTurn) && openedTurn > 0 ? openedTurn : 1;
  return {
    nominationEndsTurn: base + TERENA_LEADERSHIP_NOMINATION_TURNS,
    votingEndsTurn: base + TERENA_LEADERSHIP_NOMINATION_TURNS + TERENA_LEADERSHIP_VOTING_TURNS,
  };
}

export function terenaLeadershipQuorum(delegationSeats: number): number {
  return Math.floor(Math.max(0, delegationSeats) / 2) + 1;
}

export function terenaLeadershipMajority(ballotsCast: number): number {
  return Math.floor(Math.max(0, ballotsCast) / 2) + 1;
}

export function terenaLeadershipEligibility(input: {
  member: TerenaLeadershipDelegationMember | null | undefined;
  party: string;
}): { eligible: boolean; reason: string | null } {
  const member = input.member;
  if (!member)
    return {
      eligible: false,
      reason: "Only a seated Assembly member may hold or contest party leadership.",
    };
  if (member.seatsHeld <= 0)
    return { eligible: false, reason: "An active Assembly mandate is required." };
  if (member.party !== input.party)
    return {
      eligible: false,
      reason: "Only members of that party's seated delegation may take part.",
    };
  if (member.suspended)
    return {
      eligible: false,
      reason: "Suspended members cannot take part in Assembly leadership.",
    };
  if (member.retired)
    return { eligible: false, reason: "A retired member cannot take part in Assembly leadership." };
  return { eligible: true, reason: null };
}

export interface TerenaLeadershipTallyInput {
  round: 1 | 2;
  candidateIds: readonly string[];
  ballots: Readonly<
    Record<string, { candidateId: string; identity?: string } | { candidateId: string }>
  >;
  eligibleVoterIdentities: readonly string[];
  totalDelegationSeats: number;
  endedTurn: number;
}

export interface TerenaLeadershipTallyResult {
  round: 1 | 2;
  candidateIds: string[];
  votes: Record<string, number>;
  ballotsCast: number;
  quorum: number;
  quorumMet: boolean;
  majorityThreshold: number;
  outcome: "elected" | "runoff" | "no-quorum";
  winnerCandidateId?: string;
  runoffCandidateIds?: string[];
  tieBreak?: "candidate_id";
  endedTurn: number;
}

/**
 * Count one round of a party delegation leadership ballot. One seated member
 * casts one vote; a majority of votes cast is required with a quorum of the
 * party's seated delegation. Ties in the final round are resolved by candidate
 * id so a contest always produces a recorded winner.
 */
export function tallyTerenaLeadershipRound(
  input: TerenaLeadershipTallyInput
): TerenaLeadershipTallyResult {
  const candidateIds = [...new Set(input.candidateIds)].sort();
  const eligible = new Set(input.eligibleVoterIdentities);
  const votes = Object.fromEntries(candidateIds.map((id) => [id, 0])) as Record<string, number>;
  let ballotsCast = 0;
  for (const [identity, ballot] of Object.entries(input.ballots)) {
    if (!eligible.has(identity)) continue;
    if (!candidateIds.includes(ballot.candidateId)) continue;
    ballotsCast += 1;
    votes[ballot.candidateId] = (votes[ballot.candidateId] ?? 0) + 1;
  }
  const quorum = terenaLeadershipQuorum(input.totalDelegationSeats);
  const majorityThreshold = terenaLeadershipMajority(ballotsCast);
  const quorumMet = ballotsCast >= quorum && ballotsCast > 0;
  const base = {
    round: input.round,
    candidateIds,
    votes,
    ballotsCast,
    quorum,
    quorumMet,
    majorityThreshold,
    endedTurn: input.endedTurn,
  };
  if (!quorumMet) return { ...base, outcome: "no-quorum" };
  if (candidateIds.length === 0) return { ...base, outcome: "no-quorum" };
  if (candidateIds.length === 1) {
    const only = candidateIds[0]!;
    return { ...base, outcome: "elected", winnerCandidateId: only };
  }
  const ranked = [...candidateIds].sort(
    (a, b) => (votes[b] ?? 0) - (votes[a] ?? 0) || a.localeCompare(b)
  );
  const topVotes = votes[ranked[0]!] ?? 0;
  if (topVotes >= majorityThreshold && topVotes > (votes[ranked[1]!] ?? 0)) {
    return { ...base, outcome: "elected", winnerCandidateId: ranked[0]! };
  }
  if (input.round === 1) {
    const top = ranked.filter((id) => (votes[id] ?? 0) === topVotes);
    const runoffCandidateIds = top.length >= 2 ? top.slice(0, 2) : [ranked[0]!, ranked[1]!];
    return { ...base, outcome: "runoff", runoffCandidateIds };
  }
  return {
    ...base,
    outcome: "elected",
    winnerCandidateId: ranked[0]!,
    tieBreak: "candidate_id",
  };
}

export interface TerenaWhipInfluenceInput {
  recommendation: TerenaWhipRecommendationChoice;
  /** Voter loyalty to the party or its leadership, 0..100. */
  loyalty: number;
  /** Voter susceptibility to party discipline, 0..100. */
  discipline: number;
  /** Ideological distance between voter and the recommended position, 0..10. */
  ideologicalDistance: number;
  /** Existing interpersonal relationship score, -100..100. */
  relationship: number;
  /** Political circumstances such as electoral pressure or leadership challenge, -1..1. */
  politicalCircumstance: number;
}

export interface TerenaWhipInfluenceResult {
  /** Probability the voter follows the recommendation, 0..0.95. Never a guarantee. */
  followProbability: number;
  /** Signed adjustment to a support score; abstain gives no directional push. */
  supportScoreDelta: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Convert a whip recommendation into a bounded influence on an NPC legislator.
 * Loyalty, discipline, ideology, relationships and political circumstances all
 * matter; high pressure raises compliance but never reaches certainty.
 */
export function terenaWhipInfluence(input: TerenaWhipInfluenceInput): TerenaWhipInfluenceResult {
  if (input.recommendation === "abstain") {
    return { followProbability: 0, supportScoreDelta: 0 };
  }
  const loyalty = clamp(finiteOr(input.loyalty, 50), 0, 100) / 100;
  const discipline = clamp(finiteOr(input.discipline, 50), 0, 100) / 100;
  const relationship = clamp(finiteOr(input.relationship, 0), -100, 100) / 100;
  const circumstance = clamp(finiteOr(input.politicalCircumstance, 0), -1, 1);
  const distance = clamp(finiteOr(input.ideologicalDistance, 0), 0, 10);
  const willingness =
    0.4 * loyalty +
    0.35 * discipline +
    (0.15 * (relationship + 1)) / 2 +
    (0.1 * (circumstance + 1)) / 2 -
    0.25 * (distance / 10);
  const followProbability = clamp(0.15 + 0.8 * willingness, 0.05, 0.95);
  const direction = input.recommendation === "support" ? 1 : -1;
  return {
    followProbability: Math.round(followProbability * 1000) / 1000,
    supportScoreDelta: Math.round(direction * (4 + followProbability * 8) * 1000) / 1000,
  };
}

/** Deterministic roll check for hosts that need a binary outcome from a seeded roll. */
export function terenaWhipFollows(input: TerenaWhipInfluenceInput, roll: number): boolean {
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) return false;
  return roll < terenaWhipInfluence(input).followProbability;
}

export interface TerenaLeadershipPermissions {
  legislativeStrategy: boolean;
  negotiations: boolean;
  sponsorshipPriorities: boolean;
  issueWhipRecommendations: boolean;
  assessSupport: boolean;
}

export function terenaLeadershipPermissions(
  office: TerenaLeadershipOffice
): TerenaLeadershipPermissions {
  return office === "floorLeader"
    ? {
        legislativeStrategy: true,
        negotiations: true,
        sponsorshipPriorities: true,
        issueWhipRecommendations: false,
        assessSupport: true,
      }
    : {
        legislativeStrategy: false,
        negotiations: false,
        sponsorshipPriorities: false,
        issueWhipRecommendations: true,
        assessSupport: true,
      };
}

/** Parties eligible for parliamentary leadership; independents are not a party. */
export function terenaPartyQualifiesForLeadership(party: string | null | undefined): boolean {
  return typeof party === "string" && party.length > 0 && party !== "independent";
}
