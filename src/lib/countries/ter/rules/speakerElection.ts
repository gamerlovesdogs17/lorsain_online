/**
 * Pure Terena Speaker election rules (Article IV, Section 2).
 *
 * A Speaker is elected by the seated Assembly from among its own members:
 * one member, one vote; a majority of votes cast; a quorum of a majority of
 * Assembly seats; a runoff between the two leading candidates when no one
 * reaches a majority. These functions contain no database access so the same
 * rules drive the turn host, API safeguards and focused tests.
 */

export const TERENA_SPEAKER_NOMINATION_TURNS = 2;
export const TERENA_SPEAKER_VOTING_TURNS = 1;
export const TERENA_SPEAKER_RUNOFF_TURNS = 1;
export const TERENA_SPEAKER_MAX_NOMINATION_EXTENSIONS = 2;
export const TERENA_SPEAKER_MAX_NO_QUORUM_EXTENSIONS = 3;

export type TerenaSpeakerElectionReason =
  "regular" | "vacancy" | "suspension" | "lost-mandate" | "retirement" | "death";

export type TerenaSpeakerElectionStage =
  "nominating" | "voting" | "runoff" | "completed" | "failed";

export type TerenaSpeakerPositionBasis = "nominee" | "endorsement";

export interface TerenaSpeakerPartyPosition {
  round: 1 | 2;
  basis: TerenaSpeakerPositionBasis;
  partyId: string;
  partyName: string;
  candidateId: string | null;
  candidateIdentity: string | null;
  candidateName: string | null;
  reason: string;
}

export interface TerenaSpeakerBallot {
  candidateId: string;
  castBy: "npp" | "human";
  castTurn: number;
  castAt: Date;
}

export type TerenaSpeakerRoundOutcome =
  "pending" | "elected" | "runoff" | "tie-resolved" | "no-quorum";

export interface TerenaSpeakerRound {
  round: 1 | 2;
  startedTurn: number;
  endedTurn?: number;
  candidateIds: string[];
  votes: Record<string, number>;
  ballotsCast: number;
  quorum: number;
  quorumMet: boolean;
  majorityThreshold: number;
  outcome: TerenaSpeakerRoundOutcome;
  winnerCandidateId?: string;
  runoffCandidateIds?: string[];
  tieBreak?: string;
}

export interface TerenaSpeakerProceduralOfficer {
  identity: string;
  name: string;
  memberOfficeId: string;
  since: string | null;
}

export interface TerenaSpeakerElectionState {
  stage: TerenaSpeakerElectionStage;
  reason: TerenaSpeakerElectionReason;
  termCycle: number;
  termEnd: string;
  openedTurn: number;
  openedAt: Date;
  nominationEndsTurn: number;
  votingStartsTurn: number;
  votingEndsTurn: number;
  runoffEndsTurn?: number;
  nominationExtensions: number;
  noQuorumExtensions: number;
  proceduralOfficer: TerenaSpeakerProceduralOfficer | null;
  partyPositions: TerenaSpeakerPartyPosition[];
  ballots: Record<string, TerenaSpeakerBallot>;
  rounds: TerenaSpeakerRound[];
  actionRevision?: number;
  winnerCandidateId?: string;
  winnerIdentity?: string;
  winnerName?: string;
  winnerParty?: string;
  completedTurn?: number;
  completedAt?: Date;
  terminationReason?: string;
}

export interface TerenaSpeakerCandidacyMetadata {
  identity: string;
  memberOfficeId: string;
  isNPP: boolean;
  nominatedBy: "party_caucus" | "self";
  partyName?: string;
  nominationReason?: string;
  result?: "elected" | "defeated" | "withdrawn";
}

export function terenaSpeakerQuorum(totalSeats: number): number {
  return Math.floor(Math.max(1, totalSeats) / 2) + 1;
}

export function terenaSpeakerMajority(ballotsCast: number): number {
  return Math.floor(ballotsCast / 2) + 1;
}

export interface TerenaSpeakerTiming {
  nominationEndsTurn: number;
  votingStartsTurn: number;
  votingEndsTurn: number;
  runoffEndsTurn: number;
}

/** Turn-based timetable: two turns to stand, one turn to vote, one for a runoff. */
export function terenaSpeakerElectionTiming(openedTurn: number): TerenaSpeakerTiming {
  const nominationEndsTurn = openedTurn + TERENA_SPEAKER_NOMINATION_TURNS;
  const votingStartsTurn = nominationEndsTurn;
  const votingEndsTurn = votingStartsTurn + TERENA_SPEAKER_VOTING_TURNS;
  const runoffEndsTurn = votingEndsTurn + TERENA_SPEAKER_RUNOFF_TURNS;
  return { nominationEndsTurn, votingStartsTurn, votingEndsTurn, runoffEndsTurn };
}

export interface TerenaSpeakerCandidateProfile {
  identity: string;
  name: string;
  party: string;
  partyName?: string;
  isNPP: boolean;
  influence: number;
  favorability: number;
  economic: number;
  social: number;
  seniorityBonus?: number;
  isIncumbentSpeaker?: boolean;
}

export interface TerenaSpeakerVoterProfile {
  identity: string;
  party: string;
  economic: number;
  social: number;
  strategicPreference?: "coalition_builder" | "principled_campaigner" | "institutional_operator";
  institutionalLoyalty?: number;
  factionLoyalty?: number;
  stubbornness?: number;
  relationship?: { trustScore?: number; affinityScore?: number } | null;
}

export interface TerenaSpeakerVoteInput {
  voter: TerenaSpeakerVoterProfile;
  candidate: TerenaSpeakerCandidateProfile;
  voterPartyNominee?: string | null;
  partyEndorsement?: string | null;
  coalitionPartners?: readonly string[];
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function profileCompatibility(
  voter: { economic: number; social: number },
  candidate: { economic: number; social: number }
): number {
  const ax = clamp(voter.economic, -5, 5);
  const ay = clamp(voter.social, -5, 5);
  const bx = clamp(candidate.economic, -5, 5);
  const by = clamp(candidate.social, -5, 5);
  const am = Math.hypot(ax, ay);
  const bm = Math.hypot(bx, by);
  if (am < 0.01 || bm < 0.01) return 0;
  return clamp((ax * bx + ay * by) / (am * bm), -1, 1);
}

/**
 * One NPP Assembly member's score for a Speaker candidate. Party affiliation
 * and the party's own caucus nominee dominate; ideology, coalition ties,
 * interpersonal trust/affinity, political standing and each member's
 * strategic preference modify the choice. Higher scores win.
 */
export function scoreTerenaSpeakerVote(input: TerenaSpeakerVoteInput): number {
  const { voter, candidate } = input;
  const strategic = voter.strategicPreference ?? "institutional_operator";
  const loyalty = clamp((voter.institutionalLoyalty ?? 50) / 100, 0, 1);
  const factionLoyalty = clamp((voter.factionLoyalty ?? 50) / 100, 0, 1);
  const stubbornness = clamp((voter.stubbornness ?? 50) / 100, 0, 1);
  const compatible = profileCompatibility(voter, candidate);
  const trust = clamp(voter.relationship?.trustScore ?? 0, -100, 100) / 100;
  const affinity = clamp(voter.relationship?.affinityScore ?? 0, -100, 100) / 100;
  const sameParty = candidate.party === voter.party && voter.party !== "independent";
  const partyNominee = input.voterPartyNominee === candidate.identity;
  const partyEndorsed = input.partyEndorsement === candidate.identity;
  const coalitionPartner =
    candidate.party !== voter.party &&
    candidate.party !== "independent" &&
    (input.coalitionPartners ?? []).includes(candidate.party);

  let score =
    clamp(candidate.influence, 0, 100) * 0.22 + clamp(candidate.favorability, -100, 100) * 0.1;
  score += compatible * 18;

  if (sameParty) score += 28 + loyalty * 20 + factionLoyalty * 6;
  else if (candidate.party === "independent") score += 2;
  if (partyNominee) score += 18 + loyalty * 14;
  else if (partyEndorsed) score += 10 + loyalty * 6;

  if (coalitionPartner) {
    const base =
      strategic === "coalition_builder" ? 22 : strategic === "principled_campaigner" ? 4 : 10;
    score += base * (1 - stubbornness * 0.35);
  }

  const relationshipWeight =
    strategic === "coalition_builder" ? 1.25 : strategic === "principled_campaigner" ? 0.85 : 1;
  score += trust * 14 * relationshipWeight + affinity * 16 * relationshipWeight;

  if (strategic === "principled_campaigner") score += compatible * 12;
  if (strategic === "institutional_operator") {
    if (candidate.isIncumbentSpeaker) score += 16;
    score += clamp(candidate.influence, 0, 100) * 0.06;
  }
  if (strategic === "coalition_builder" && candidate.isIncumbentSpeaker) score += 4;
  if (candidate.isIncumbentSpeaker && sameParty) score += 8;

  return Math.round(score * 1000) / 1000;
}

/** Party caucus choice of its nomination for Speaker. */
export function scoreTerenaSpeakerCaucusNomination(input: {
  influence: number;
  favorability: number;
  incumbent?: boolean;
  seniorityBonus?: number;
  strategicPreference?: "coalition_builder" | "principled_campaigner" | "institutional_operator";
}): number {
  const strategicBonus =
    input.strategicPreference === "institutional_operator"
      ? 6
      : input.strategicPreference === "coalition_builder"
        ? 3
        : 1;
  return (
    clamp(input.influence, 0, 100) * 0.55 +
    clamp(input.favorability, -100, 100) * 0.25 +
    (input.incumbent ? 45 : 0) +
    clamp(input.seniorityBonus ?? 0, 0, 12) +
    strategicBonus
  );
}

/** Party organization position among finalists (or sole nominee). */
export function scoreTerenaSpeakerPartyEndorsement(input: {
  party: string;
  economic: number;
  social: number;
  candidate: TerenaSpeakerCandidateProfile;
  coalitionPartners?: readonly string[];
}): number {
  return scoreTerenaSpeakerVote({
    voter: {
      identity: `party:${input.party}`,
      party: input.party,
      economic: input.economic,
      social: input.social,
      strategicPreference: "institutional_operator",
      institutionalLoyalty: 70,
      factionLoyalty: 60,
      stubbornness: 45,
    },
    candidate: input.candidate,
    coalitionPartners: input.coalitionPartners,
  });
}

export interface TerenaSpeakerSeniority {
  since: string | null;
  identity: string;
}

export interface ResolveTerenaSpeakerRoundInput {
  round: 1 | 2;
  candidateIds: readonly string[];
  votes: Record<string, number>;
  totalSeats: number;
  previousVotes?: Record<string, number>;
  seniority?: Record<string, TerenaSpeakerSeniority>;
}

export interface ResolvedTerenaSpeakerRound {
  outcome: TerenaSpeakerRoundOutcome;
  quorum: number;
  ballotsCast: number;
  quorumMet: boolean;
  majorityThreshold: number;
  winnerCandidateId?: string;
  runoffCandidateIds?: string[];
  tieBreak?: string;
}

export function resolveTerenaSpeakerRound(
  input: ResolveTerenaSpeakerRoundInput
): ResolvedTerenaSpeakerRound {
  const quorum = terenaSpeakerQuorum(input.totalSeats);
  const valid = [...new Set(input.candidateIds.filter((id) => typeof id === "string" && id))];
  const votes: Record<string, number> = {};
  for (const id of valid) votes[id] = Math.max(0, Math.floor(input.votes[id] ?? 0));
  const ballotsCast = Object.values(votes).reduce((sum, count) => sum + count, 0);
  const quorumMet = ballotsCast >= quorum;
  const majorityThreshold = terenaSpeakerMajority(ballotsCast);
  if (!quorumMet || ballotsCast === 0 || valid.length === 0) {
    return { outcome: "no-quorum", quorum, ballotsCast, quorumMet, majorityThreshold };
  }

  const ordered = [...valid].sort((a, b) => votes[b]! - votes[a]! || a.localeCompare(b));
  const topId = ordered[0]!;
  if (votes[topId]! >= majorityThreshold) {
    return {
      outcome: "elected",
      quorum,
      ballotsCast,
      quorumMet,
      majorityThreshold,
      winnerCandidateId: topId,
    };
  }

  if (input.round === 1) {
    const positive = ordered.filter((id) => votes[id]! > 0);
    const topVotes = votes[positive[0] ?? topId] ?? 0;
    const secondVotes = positive.length > 1 ? (votes[positive[1]!] ?? 0) : topVotes;
    const runoffCandidateIds = positive
      .filter((id) => votes[id] === topVotes || votes[id] === secondVotes)
      .sort((a, b) => votes[b]! - votes[a]! || a.localeCompare(b));
    return {
      outcome: "runoff",
      quorum,
      ballotsCast,
      quorumMet,
      majorityThreshold,
      runoffCandidateIds,
    };
  }

  // A runoff without a majority is resolved by prior-round support, then
  // continuous Assembly seniority, then the stable member identity.
  const topVotes = votes[ordered[0]!] ?? 0;
  const finalists = ordered.filter((id) => votes[id] === topVotes);
  let pool = finalists;
  let tieBreak = "highest runoff vote";
  if (pool.length > 1 && input.previousVotes) {
    const previous = (id: string) => input.previousVotes?.[id] ?? 0;
    const bestPrevious = Math.max(...pool.map(previous));
    const narrowed = pool.filter((id) => previous(id) === bestPrevious);
    if (narrowed.length < pool.length) {
      pool = narrowed;
      tieBreak = "highest first-round vote";
    }
  }
  if (pool.length > 1 && input.seniority) {
    const dated = pool.filter((id) => !!input.seniority?.[id]?.since);
    if (dated.length > 0) {
      const earliest = [...dated].sort(
        (a, b) =>
          input.seniority![a]!.since!.localeCompare(input.seniority![b]!.since!) ||
          a.localeCompare(b)
      )[0]!;
      pool = [earliest];
      tieBreak = "longest continuous Assembly service";
    }
  }
  if (pool.length > 1) {
    pool = [...pool].sort((a, b) => a.localeCompare(b));
    tieBreak = "stable member identity (lot)";
  }
  return {
    outcome: "tie-resolved",
    quorum,
    ballotsCast,
    quorumMet,
    majorityThreshold,
    winnerCandidateId: pool[0]!,
    tieBreak,
  };
}

/**
 * Recount ballots from the current eligible voter roster, keeping only
 * ballots cast for eligible candidates. A voter who left the Assembly or was
 * suspended is not represented; no ballot is ever fabricated for a human.
 */
export function tallyTerenaSpeakerBallots(input: {
  ballots: Record<string, TerenaSpeakerBallot>;
  eligibleVoters: ReadonlySet<string>;
  candidateIds: readonly string[];
}): { votes: Record<string, number>; ballotsCast: number } {
  const validCandidates = new Set(input.candidateIds);
  const votes: Record<string, number> = {};
  for (const id of input.candidateIds) votes[id] = 0;
  let ballotsCast = 0;
  for (const [voterId, ballot] of Object.entries(input.ballots)) {
    if (!input.eligibleVoters.has(voterId)) continue;
    if (!validCandidates.has(ballot.candidateId)) continue;
    votes[ballot.candidateId] = (votes[ballot.candidateId] ?? 0) + 1;
    ballotsCast += 1;
  }
  return { votes, ballotsCast };
}
