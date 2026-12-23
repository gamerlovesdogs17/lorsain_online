/**
 * Pure Terena constitutional accountability rules.
 *
 * Implements the recall, impeachment, emergency and removal timing
 * thresholds fixed by the Constitution (Articles V, VIII, X and XI). The
 * national recall vote and Assembly confirmation thresholds are not fixed
 * numerically beyond the Constitution text, so the pure rules use a strict
 * majority of valid votes / seated Assembly seats and never grant
 * discretionary authority outside those votes.
 */

export const TERENA_RECALL_ASSEMBLY_NUMERATOR = 3;
export const TERENA_RECALL_ASSEMBLY_DENOMINATOR = 5;
export const TERENA_IMPEACHMENT_ASSEMBLY_NUMERATOR = 2;
export const TERENA_IMPEACHMENT_ASSEMBLY_DENOMINATOR = 3;
export const TERENA_RECALL_ASSEMBLY_TURNS = 3;
export const TERENA_RECALL_NATIONAL_VOTE_TURNS = 6;
export const TERENA_RECALL_RETRY_COOLDOWN_TURNS = 12;
export const TERENA_IMPEACHMENT_ASSEMBLY_TURNS = 3;
export const TERENA_IMPEACHMENT_RETRY_COOLDOWN_TURNS = 12;
export const TERENA_EMERGENCY_ASSEMBLY_VOTE_TURNS = 2;
export const TERENA_EMERGENCY_DEFAULT_EXTENSION_DAYS = 30;
export const TERENA_TURNS_PER_YEAR = 48;
export const TERENA_DAYS_PER_YEAR = 365;

export type TerenaAccountabilityChoice = "for" | "against" | "abstain";
export type TerenaRecallNationalChoice = "remove" | "retain" | "abstain";
export type TerenaEmergencyMotionKind = "confirm" | "terminate" | "extend";
export type TerenaImpeachableOffice = "president" | "minister" | "speaker";
export type TerenaImpeachmentStatus =
  "assembly_vote" | "court" | "removed" | "retained" | "failed" | "cancelled";
export type TerenaRecallStatus =
  "assembly_vote" | "national_vote" | "removed" | "retained" | "failed" | "cancelled";
export type TerenaEmergencyStatus =
  "pending_confirmation" | "active" | "expired" | "terminated" | "annulled";

export interface TerenaAccountabilityVote {
  choice: TerenaAccountabilityChoice;
  castTurn: number;
}

export interface TerenaRecallNationalVoteRecord {
  choice: TerenaRecallNationalChoice;
  castTurn: number;
}

export interface TerenaAccountabilitySeatEntry {
  identity: string;
  seats: number;
}

export interface TerenaAccountabilityTally {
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

export interface TerenaRecallNationalVoteTally {
  removeVotes: number;
  retainVotes: number;
  abstainVotes: number;
  validVotes: number;
  totalVotes: number;
  approved: boolean;
}

export interface TerenaEmergencyRuleShape {
  declaredBy: "president" | "assembly";
  confirmationRequired: boolean;
  confirmationDeadlineDays: number | null;
  initialDurationDays: number;
  renewalPeriodDays: number | null;
  assemblyMayTerminate: boolean;
  courtReviewRequired: boolean;
  assemblyMotionCanConfirm?: boolean;
}

export interface TerenaEmergencySchedule {
  initialExpiresTurn: number;
  confirmationDeadlineTurn: number | null;
  extensionMaxDays: number;
  extensionTurns: number;
  confirmationVoteEndsTurn: number;
}

export interface TerenaRecallSuccession {
  actingIdentity: string | null;
  actingName: string | null;
  pending: boolean;
}

export interface TerenaRecallMotion {
  id: string;
  targetOfficeId: string;
  targetIdentity: string;
  targetName: string;
  targetParty?: string;
  filedByCharacterId?: string;
  filedByName: string;
  filedTurn: number;
  status: TerenaRecallStatus;
  assemblyVotingEndsTurn: number;
  assemblyVotes: Record<string, TerenaAccountabilityVote>;
  assemblyTally?: TerenaAccountabilityTally;
  nationalVoteStartsTurn?: number;
  nationalVoteEndsTurn?: number;
  nationalVotes?: Record<string, TerenaRecallNationalVoteRecord>;
  nationalTally?: TerenaRecallNationalVoteTally;
  resolvedTurn?: number;
  certifiedTurn?: number;
  certifiedDate?: string;
  retryAfterTurn?: number;
  succession?: TerenaRecallSuccession;
}

export interface TerenaImpeachmentMotion {
  id: string;
  targetOfficeId: string;
  targetIdentity: string;
  targetName: string;
  /** Impeachable constitutional office. Older rows without it are presidential. */
  targetOffice?: TerenaImpeachableOffice;
  targetOfficeLabel?: string;
  targetParty?: string;
  filedByCharacterId?: string;
  filedByName: string;
  filedTurn: number;
  status: TerenaImpeachmentStatus;
  assemblyVotingEndsTurn: number;
  assemblyVotes: Record<string, TerenaAccountabilityVote>;
  assemblyTally?: TerenaAccountabilityTally;
  chargedTurn?: number;
  caseId?: string;
  courtDecision?: string;
  resolvedTurn?: number;
  certifiedTurn?: number;
  certifiedDate?: string;
  retryAfterTurn?: number;
  succession?: TerenaRecallSuccession;
}

export interface TerenaEmergencyAssemblyMotion {
  id: string;
  kind: TerenaEmergencyMotionKind;
  openedTurn: number;
  votingEndsTurn: number;
  requestedExtensionDays?: number;
  filedByCharacterId?: string;
  filedByName?: string;
  votes: Record<string, TerenaAccountabilityVote>;
  tally?: TerenaAccountabilityTally;
  status: "open" | "approved" | "rejected" | "cancelled";
  resolvedTurn?: number;
}

export interface TerenaEmergencyDeclaration {
  id: string;
  declaredByIdentity: string;
  declaredByName: string;
  declaredParty?: string;
  declaredTurn: number;
  declaredDate: string;
  reason: string;
  scope?: string;
  rule: TerenaEmergencyRuleShape;
  confirmationDeadlineTurn: number | null;
  initialExpiresTurn: number;
  currentExpiresTurn: number;
  extensions: { approvedTurn: number; days: number; newExpiresTurn: number }[];
  assemblyMotions: TerenaEmergencyAssemblyMotion[];
  status: TerenaEmergencyStatus;
  courtCaseId?: string;
  courtDecision?: string;
  resolvedTurn?: number;
  resolvedDate?: string;
}

export interface TerenaAccountabilityHistoryEntry {
  id: string;
  kind:
    | "recall_filed"
    | "recall_referred"
    | "recall_failed"
    | "recall_removed"
    | "recall_retained"
    | "recall_cancelled"
    | "impeachment_filed"
    | "impeachment_charged"
    | "impeachment_failed"
    | "impeachment_removed"
    | "impeachment_retained"
    | "impeachment_cancelled"
    | "emergency_declared"
    | "emergency_confirmed"
    | "emergency_rejected"
    | "emergency_extended"
    | "emergency_terminated"
    | "emergency_expired"
    | "emergency_annulled"
    | "succession_seated";
  at: Date;
  turn: number;
  motionId: string;
  summary: string;
}

export interface TerenaAccountabilityState {
  version: 1;
  recalls: TerenaRecallMotion[];
  impeachments: TerenaImpeachmentMotion[];
  emergencies: TerenaEmergencyDeclaration[];
  history: TerenaAccountabilityHistoryEntry[];
}

export interface TerenaAccountabilityLeaderInput {
  nppParty: string;
  leaderParty?: string | null;
  nppStance?: { economic: number; social: number } | null;
  leaderStance?: { economic: number; social: number } | null;
  coalitionPartner?: boolean;
  publicApproval?: number | null;
}

export interface TerenaImpeachmentNppInput extends TerenaAccountabilityLeaderInput {
  misconductSeverity?: number | null;
}

export interface TerenaEmergencyNppInput extends TerenaAccountabilityLeaderInput {
  kind: TerenaEmergencyMotionKind;
  emergencyAgeTurns?: number;
  requestedExtensionDays?: number;
}

export function emptyTerenaAccountabilityState(): TerenaAccountabilityState {
  return { version: 1, recalls: [], impeachments: [], emergencies: [], history: [] };
}

function assertPositiveTurn(turn: number, label: string): void {
  if (!Number.isSafeInteger(turn) || turn < 1) {
    throw new Error(`${label} requires a positive integer turn`);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function usableStance(
  stance: { economic: number; social: number } | null | undefined
): { economic: number; social: number } | null {
  if (!stance) return null;
  if (typeof stance.economic !== "number" || !Number.isFinite(stance.economic)) return null;
  if (typeof stance.social !== "number" || !Number.isFinite(stance.social)) return null;
  return stance;
}

export function terenaRecallSeatsRequired(totalSeats: number): number {
  if (!Number.isSafeInteger(totalSeats) || totalSeats < 1) return 0;
  return Math.ceil(
    (totalSeats * TERENA_RECALL_ASSEMBLY_NUMERATOR) / TERENA_RECALL_ASSEMBLY_DENOMINATOR
  );
}

export function terenaImpeachmentSeatsRequired(totalSeats: number): number {
  if (!Number.isSafeInteger(totalSeats) || totalSeats < 1) return 0;
  return Math.ceil(
    (totalSeats * TERENA_IMPEACHMENT_ASSEMBLY_NUMERATOR) / TERENA_IMPEACHMENT_ASSEMBLY_DENOMINATOR
  );
}

export function terenaEmergencyAssemblySeatsRequired(totalSeats: number): number {
  if (!Number.isSafeInteger(totalSeats) || totalSeats < 1) return 0;
  return Math.floor(totalSeats / 2) + 1;
}

export function terenaRecallReferralTimeline(filedTurn: number): {
  votingEndsTurn: number;
} {
  assertPositiveTurn(filedTurn, "Recall filing");
  return { votingEndsTurn: filedTurn + TERENA_RECALL_ASSEMBLY_TURNS };
}

export function terenaRecallNationalVoteTimeline(referredTurn: number): {
  votingStartsTurn: number;
  votingEndsTurn: number;
} {
  assertPositiveTurn(referredTurn, "Recall referral");
  const votingStartsTurn = referredTurn + 1;
  return {
    votingStartsTurn,
    votingEndsTurn: votingStartsTurn + TERENA_RECALL_NATIONAL_VOTE_TURNS,
  };
}

export function terenaImpeachmentAssemblyTimeline(filedTurn: number): {
  votingEndsTurn: number;
} {
  assertPositiveTurn(filedTurn, "Impeachment filing");
  return { votingEndsTurn: filedTurn + TERENA_IMPEACHMENT_ASSEMBLY_TURNS };
}

export function terenaRecallRetryAfterTurn(resolvedTurn: number): number {
  assertPositiveTurn(resolvedTurn, "Recall resolution");
  return resolvedTurn + TERENA_RECALL_RETRY_COOLDOWN_TURNS;
}

export function terenaImpeachmentRetryAfterTurn(resolvedTurn: number): number {
  assertPositiveTurn(resolvedTurn, "Impeachment resolution");
  return resolvedTurn + TERENA_IMPEACHMENT_RETRY_COOLDOWN_TURNS;
}

export function terenaEmergencyDelayTurns(days: number): number {
  if (!Number.isFinite(days) || days <= 0) return 0;
  return Math.max(1, Math.ceil((days * TERENA_TURNS_PER_YEAR) / TERENA_DAYS_PER_YEAR));
}

export function terenaEmergencySchedule(
  declaredTurn: number,
  rule: TerenaEmergencyRuleShape
): TerenaEmergencySchedule {
  assertPositiveTurn(declaredTurn, "Emergency declaration");
  const initialTurns = terenaEmergencyDelayTurns(rule.initialDurationDays);
  const initialExpiresTurn = declaredTurn + Math.max(1, initialTurns);
  const confirmationDeadlineTurn = rule.confirmationRequired
    ? declaredTurn +
      Math.max(
        1,
        terenaEmergencyDelayTurns(rule.confirmationDeadlineDays ?? rule.initialDurationDays)
      )
    : null;
  const extensionMaxDays = rule.renewalPeriodDays ?? TERENA_EMERGENCY_DEFAULT_EXTENSION_DAYS;
  return {
    initialExpiresTurn,
    confirmationDeadlineTurn,
    extensionMaxDays,
    extensionTurns: Math.max(1, terenaEmergencyDelayTurns(extensionMaxDays)),
    confirmationVoteEndsTurn: declaredTurn + TERENA_EMERGENCY_ASSEMBLY_VOTE_TURNS,
  };
}

export function terenaEmergencyMotionWindow(openedTurn: number): { votingEndsTurn: number } {
  assertPositiveTurn(openedTurn, "Emergency motion");
  return { votingEndsTurn: openedTurn + TERENA_EMERGENCY_ASSEMBLY_VOTE_TURNS };
}

export function terenaEmergencyExtensionDaysAllowed(
  requestedDays: number,
  rule: TerenaEmergencyRuleShape
): boolean {
  const max = rule.renewalPeriodDays ?? TERENA_EMERGENCY_DEFAULT_EXTENSION_DAYS;
  return (
    Number.isSafeInteger(requestedDays) && requestedDays >= 1 && requestedDays <= Math.min(30, max)
  );
}

export function tallyTerenaWeightedVotes(input: {
  voterSeats: readonly TerenaAccountabilitySeatEntry[];
  votes: Readonly<Record<string, { choice: TerenaAccountabilityChoice } | undefined>>;
  seatsRequired: number;
}): TerenaAccountabilityTally {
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
    if (vote.choice === "for") {
      seatsFor += seats;
      ballotsFor += 1;
    } else if (vote.choice === "against") {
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
  const seatsRequired = Math.max(0, input.seatsRequired);
  return {
    totalSeats,
    seatsFor,
    seatsAgainst,
    seatsAbstain,
    seatsNotVoting: totalSeats - seatsFor - seatsAgainst - seatsAbstain,
    seatsRequired,
    thresholdMet: totalSeats > 0 && seatsFor >= seatsRequired,
    eligibleVoters: seatsByIdentity.size,
    votesCast,
    ballotsFor,
    ballotsAgainst,
    ballotsAbstain,
  };
}

export function tallyTerenaRecallNationalVote(
  votes: Readonly<Record<string, TerenaRecallNationalVoteRecord | undefined>>
): TerenaRecallNationalVoteTally {
  let removeVotes = 0;
  let retainVotes = 0;
  let abstainVotes = 0;
  for (const vote of Object.values(votes)) {
    if (!vote) continue;
    if (vote.choice === "remove") removeVotes += 1;
    else if (vote.choice === "retain") retainVotes += 1;
    else if (vote.choice === "abstain") abstainVotes += 1;
  }
  const validVotes = removeVotes + retainVotes;
  return {
    removeVotes,
    retainVotes,
    abstainVotes,
    validVotes,
    totalVotes: validVotes + abstainVotes,
    approved: validVotes > 0 && removeVotes > retainVotes,
  };
}

/**
 * Deterministic autonomous presidential-removal preference. Same-party and
 * coalition ties defend the President; ideological distance and low approval
 * push toward removal; uncertain voters abstain.
 */
export function terenaPresidentialRemovalNppChoice(
  input: TerenaAccountabilityLeaderInput
): "remove" | "retain" | "abstain" {
  const nppStance = usableStance(input.nppStance);
  const leaderStance = usableStance(input.leaderStance);
  let score = 0.45;
  if (nppStance && leaderStance) {
    const economicGap = Math.min(10, Math.abs(nppStance.economic - leaderStance.economic));
    const socialGap = Math.min(10, Math.abs(nppStance.social - leaderStance.social));
    score = 0.15 + 0.7 * Math.min(1, (economicGap + socialGap) / 14);
  }
  const sameParty = !!input.leaderParty && input.nppParty === input.leaderParty;
  if (sameParty) score -= 0.4;
  if (input.coalitionPartner) score -= 0.15;
  if (
    !sameParty &&
    !!input.leaderParty &&
    input.nppParty !== "independent" &&
    input.nppParty !== input.leaderParty
  ) {
    score += 0.06;
  }
  if (typeof input.publicApproval === "number" && Number.isFinite(input.publicApproval)) {
    score += clamp((45 - input.publicApproval) / 250, -0.1, 0.12);
  }
  score = clamp(score, 0, 1);
  if (score >= 0.58) return "remove";
  if (score <= 0.42) return "retain";
  return "abstain";
}

export function terenaImpeachmentNppChoice(
  input: TerenaImpeachmentNppInput
): TerenaAccountabilityChoice {
  let score = 0.45;
  const nppStance = usableStance(input.nppStance);
  const leaderStance = usableStance(input.leaderStance);
  if (nppStance && leaderStance) {
    const economicGap = Math.min(10, Math.abs(nppStance.economic - leaderStance.economic));
    const socialGap = Math.min(10, Math.abs(nppStance.social - leaderStance.social));
    score = 0.15 + 0.7 * Math.min(1, (economicGap + socialGap) / 14);
  }
  const sameParty = !!input.leaderParty && input.nppParty === input.leaderParty;
  if (sameParty) score -= 0.4;
  if (input.coalitionPartner) score -= 0.15;
  if (
    !sameParty &&
    !!input.leaderParty &&
    input.nppParty !== "independent" &&
    input.nppParty !== input.leaderParty
  ) {
    score += 0.06;
  }
  if (typeof input.misconductSeverity === "number" && Number.isFinite(input.misconductSeverity)) {
    score += clamp(input.misconductSeverity, 0, 1) * 0.2 - 0.1;
  }
  if (typeof input.publicApproval === "number" && Number.isFinite(input.publicApproval)) {
    score += clamp((45 - input.publicApproval) / 250, -0.1, 0.12);
  }
  score = clamp(score, 0, 1);
  if (score >= 0.58) return "for";
  if (score <= 0.42) return "against";
  return "abstain";
}

export function terenaEmergencyNppChoice(
  input: TerenaEmergencyNppInput
): TerenaAccountabilityChoice {
  const sameParty = !!input.leaderParty && input.nppParty === input.leaderParty;
  let support = 0.4;
  if (sameParty) support += 0.35;
  if (input.coalitionPartner) support += 0.08;
  if (typeof input.publicApproval === "number" && Number.isFinite(input.publicApproval)) {
    support += clamp((input.publicApproval - 45) / 250, -0.1, 0.12);
  }
  if (input.kind === "extend") {
    const age = Math.max(0, input.emergencyAgeTurns ?? 0);
    support -= Math.min(0.15, age * 0.02);
    const days = input.requestedExtensionDays ?? TERENA_EMERGENCY_DEFAULT_EXTENSION_DAYS;
    if (days > 30) support -= 0.2;
  }
  support = clamp(support, 0, 1);
  if (input.kind === "terminate") {
    if (support <= 0.45) return "for";
    if (support >= 0.6) return "against";
    return "abstain";
  }
  if (support >= 0.58) return "for";
  if (support <= 0.42) return "against";
  return "abstain";
}

export function terenaRecallNationalNppChoice(
  input: TerenaAccountabilityLeaderInput & {
    presidentStance?: { economic: number; social: number } | null;
  }
): TerenaRecallNationalChoice {
  return terenaPresidentialRemovalNppChoice({
    ...input,
    leaderStance: input.presidentStance ?? input.leaderStance,
  });
}
