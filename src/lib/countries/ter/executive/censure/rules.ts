/**
 * Pure Terena ministerial censure rules (Constitution Article V, Section 2).
 *
 * The Assembly removes an individual Minister when censure votes reach the
 * statutory 55 percent threshold, measured against all seated Assembly seats.
 * Members who abstain or do not vote therefore count against removal.
 */

export const TERENA_CENSURE_THRESHOLD_NUMERATOR = 55;
export const TERENA_CENSURE_THRESHOLD_DENOMINATOR = 100;
export const TERENA_CENSURE_DEBATE_TURNS = 2;
export const TERENA_CENSURE_VOTING_TURNS = 3;
export const TERENA_CENSURE_RETRY_COOLDOWN_TURNS = 6;

export type TerenaCensureChoice = "censure" | "oppose" | "abstain";

export interface TerenaCensureStance {
  economic: number;
  social: number;
}

export interface TerenaCensureTimeline {
  debateEndsTurn: number;
  votingStartsTurn: number;
  votingEndsTurn: number;
}

export function terenaCensureTimeline(filedTurn: number): TerenaCensureTimeline {
  if (!Number.isSafeInteger(filedTurn) || filedTurn < 1) {
    throw new Error("Censure filing requires a positive integer turn");
  }
  const votingStartsTurn = filedTurn + TERENA_CENSURE_DEBATE_TURNS;
  return {
    debateEndsTurn: votingStartsTurn,
    votingStartsTurn,
    votingEndsTurn: votingStartsTurn + TERENA_CENSURE_VOTING_TURNS,
  };
}

export function terenaCensureSeatsRequired(totalSeats: number): number {
  if (!Number.isSafeInteger(totalSeats) || totalSeats < 1) return 0;
  return Math.ceil(
    (totalSeats * TERENA_CENSURE_THRESHOLD_NUMERATOR) / TERENA_CENSURE_THRESHOLD_DENOMINATOR
  );
}

export function terenaCensureRetryAfterTurn(resolvedTurn: number): number {
  if (!Number.isSafeInteger(resolvedTurn) || resolvedTurn < 1) {
    throw new Error("Censure resolution requires a positive integer turn");
  }
  return resolvedTurn + TERENA_CENSURE_RETRY_COOLDOWN_TURNS;
}

export interface TerenaCensureNppVoteInput {
  nppParty: string;
  nppStance?: TerenaCensureStance | null;
  targetParty?: string | null;
  targetStance?: TerenaCensureStance | null;
  presidentParty?: string | null;
  coalitionPartner?: boolean;
  publicApproval?: number | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function usableStance(stance: TerenaCensureStance | null | undefined): TerenaCensureStance | null {
  if (!stance) return null;
  if (typeof stance.economic !== "number" || !Number.isFinite(stance.economic)) return null;
  if (typeof stance.social !== "number" || !Number.isFinite(stance.social)) return null;
  return stance;
}

/**
 * Deterministic autonomous vote for one seated NPP Assembly bloc.
 * Party loyalty and coalition ties defend a minister; ideological distance
 * and low public approval push toward censure. Uncertain blocs abstain.
 */
export function terenaCensureNppChoice(input: TerenaCensureNppVoteInput): TerenaCensureChoice {
  const nppStance = usableStance(input.nppStance);
  const targetStance = usableStance(input.targetStance);
  let score = 0.45;
  if (nppStance && targetStance) {
    const economicGap = Math.min(10, Math.abs(nppStance.economic - targetStance.economic));
    const socialGap = Math.min(10, Math.abs(nppStance.social - targetStance.social));
    score = 0.15 + 0.7 * Math.min(1, (economicGap + socialGap) / 14);
  }
  const sameParty = !!input.targetParty && input.nppParty === input.targetParty;
  if (sameParty) score -= 0.35;
  if (input.coalitionPartner) score -= 0.12;
  if (input.presidentParty && input.nppParty === input.presidentParty) score -= 0.08;
  if (
    !sameParty &&
    !!input.targetParty &&
    input.nppParty !== "independent" &&
    input.nppParty !== input.targetParty
  ) {
    score += 0.06;
  }
  if (typeof input.publicApproval === "number" && Number.isFinite(input.publicApproval)) {
    score += clamp((45 - input.publicApproval) / 250, -0.08, 0.1);
  }
  score = clamp(score, 0, 1);
  if (score >= 0.58) return "censure";
  if (score <= 0.42) return "oppose";
  return "abstain";
}

export interface TerenaCensureSeatEntry {
  identity: string;
  seats: number;
}

export interface TerenaCensureTallyResult {
  totalSeats: number;
  seatsFor: number;
  seatsAgainst: number;
  seatsAbstain: number;
  seatsNotVoting: number;
  seatsRequired: number;
  thresholdMet: boolean;
  eligibleVoters: number;
  votesCast: number;
  ballotsFor: number;
  ballotsAgainst: number;
  ballotsAbstain: number;
}

/**
 * Seat-weighted tally over the live Assembly roster. Callers pass every seated
 * identity with aggregated seat weight, so stale vote entries and expired
 * mandates never count. Total seats equals for plus against plus abstain plus
 * not voting.
 */
export function tallyTerenaCensureVotes(input: {
  voterSeats: readonly TerenaCensureSeatEntry[];
  votes: Readonly<Record<string, { choice: TerenaCensureChoice } | undefined>>;
}): TerenaCensureTallyResult {
  const seatsByIdentity = new Map<string, number>();
  for (const row of input.voterSeats) {
    if (!row.identity || !Number.isSafeInteger(row.seats) || row.seats < 0) continue;
    seatsByIdentity.set(row.identity, (seatsByIdentity.get(row.identity) ?? 0) + row.seats);
  }
  let totalSeats = 0;
  let seatsFor = 0;
  let seatsAgainst = 0;
  let seatsAbstain = 0;
  let votesCast = 0;
  let ballotsFor = 0;
  let ballotsAgainst = 0;
  let ballotsAbstain = 0;
  for (const [identity, seats] of seatsByIdentity) {
    totalSeats += seats;
    const vote = input.votes[identity];
    if (!vote) continue;
    if (vote.choice === "censure") {
      seatsFor += seats;
      ballotsFor += 1;
    } else if (vote.choice === "oppose") {
      seatsAgainst += seats;
      ballotsAgainst += 1;
    } else if (vote.choice === "abstain") {
      seatsAbstain += seats;
      ballotsAbstain += 1;
    } else {
      continue;
    }
    votesCast += 1;
  }
  const seatsRequired = terenaCensureSeatsRequired(totalSeats);
  const thresholdMet = totalSeats > 0 && seatsFor >= seatsRequired;
  return {
    totalSeats,
    seatsFor,
    seatsAgainst,
    seatsAbstain,
    seatsNotVoting: totalSeats - seatsFor - seatsAgainst - seatsAbstain,
    seatsRequired,
    thresholdMet,
    eligibleVoters: seatsByIdentity.size,
    votesCast,
    ballotsFor,
    ballotsAgainst,
    ballotsAbstain,
  };
}
