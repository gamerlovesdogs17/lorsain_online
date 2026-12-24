/**
 * Pure Terena executive rules: cabinet formation, executive regulations,
 * Assembly review, treaty ratification, and bounded autonomous NPC decisions.
 * All functions are synchronous and take plain data.
 */
import type { ConstitutionalOrderState } from "../rules/constitutionalOrder";
import {
  terenaCabinetFormationRule,
  terenaExecutiveAuthorityRule,
  terenaTreatyApprovalRule,
} from "../rules/constitutionalLaw";
import type {
  TerenaExecutiveRegulationKind,
  TerenaPolicyStance,
  TerenaRegulationVoteChoice,
  TerenaTreatyCategory,
  TerenaTreatyVoteChoice,
} from "./state";

export const TERENA_TURNS_PER_YEAR = 48;
export const TERENA_REGULATION_REVIEW_DAYS = 60;
export const TERENA_REGULATION_REVIEW_TURNS = Math.ceil(
  TERENA_REGULATION_REVIEW_DAYS / (365 / TERENA_TURNS_PER_YEAR)
);
export const TERENA_TREATY_REVIEW_TURNS = 3;
export const TERENA_DIRECTIVE_MAX_ACTIVE = 2;
export const TERENA_NPC_ACTION_COOLDOWN_TURNS = 4;
export const TERENA_CABINET_VACANCY_GRACE_TURNS = 2;
export const TERENA_NPC_PRIORITY_COOLDOWN_TURNS = 2;
export const TERENA_CABINET_HISTORY_LIMIT = 400;
export const TERENA_REGULATION_RESOLVED_LIMIT = 80;
export const TERENA_TREATY_RESOLVED_LIMIT = 60;
export const TERENA_EXECUTIVE_TITLE_MAX = 160;
export const TERENA_EXECUTIVE_TEXT_MAX = 1200;
export const TERENA_EXECUTIVE_BASIS_MAX = 200;

export const TERENA_REGULATION_KINDS: readonly TerenaExecutiveRegulationKind[] = [
  "major_regulation",
  "minor_regulation",
  "directive",
];
export const TERENA_TREATY_CATEGORIES: readonly TerenaTreatyCategory[] = [
  "trade",
  "defence",
  "cooperation",
  "other",
];

function trimLength(value: unknown): number {
  return typeof value === "string" ? value.trim().length : 0;
}

export function terenaExecutiveTextError(input: {
  title: string;
  text: string;
  legalBasis: string;
}): string | null {
  const title = trimLength(input.title);
  if (title < 3 || title > TERENA_EXECUTIVE_TITLE_MAX) {
    return `Title must contain 3 to ${TERENA_EXECUTIVE_TITLE_MAX} characters.`;
  }
  const text = trimLength(input.text);
  if (text < 10 || text > TERENA_EXECUTIVE_TEXT_MAX) {
    return `Text must contain 10 to ${TERENA_EXECUTIVE_TEXT_MAX} characters.`;
  }
  const basis = trimLength(input.legalBasis);
  if (basis < 3 || basis > TERENA_EXECUTIVE_BASIS_MAX) {
    return `Legal basis must contain 3 to ${TERENA_EXECUTIVE_BASIS_MAX} characters.`;
  }
  return null;
}

export function terenaTreatyTextError(input: {
  title: string;
  summary: string;
  partner: string;
}): string | null {
  const title = trimLength(input.title);
  if (title < 3 || title > TERENA_EXECUTIVE_TITLE_MAX) {
    return `Title must contain 3 to ${TERENA_EXECUTIVE_TITLE_MAX} characters.`;
  }
  const summary = trimLength(input.summary);
  if (summary < 10 || summary > TERENA_EXECUTIVE_TEXT_MAX) {
    return `Summary must contain 10 to ${TERENA_EXECUTIVE_TEXT_MAX} characters.`;
  }
  const partner = trimLength(input.partner);
  if (partner < 2 || partner > 120) {
    return "Partner must contain 2 to 120 characters.";
  }
  return null;
}

function rationalFraction(fraction: number): { numerator: number; denominator: number } | null {
  const candidates: Array<[number, number, number]> = [
    [1, 2, 0.5],
    [3, 5, 0.6],
    [2, 3, 2 / 3],
    [3, 4, 0.75],
  ];
  for (const [numerator, denominator, target] of candidates) {
    if (Math.abs(fraction - target) < 1e-4) return { numerator, denominator };
  }
  return null;
}

/**
 * Seat threshold for a constitutional fraction. Fractions stated as repeating
 * decimals (two-thirds is stored as 0.6666667) resolve to their exact ratio, so
 * two-thirds of 420 is 280 and not 281.
 */
export function terenaSeatThreshold(totalSeats: number, fraction: number): number {
  if (!Number.isSafeInteger(totalSeats) || totalSeats < 1) return 0;
  if (!Number.isFinite(fraction) || fraction <= 0) return 0;
  if (fraction >= 1) return totalSeats;
  const rational = rationalFraction(fraction);
  if (rational) {
    return Math.ceil((totalSeats * rational.numerator) / rational.denominator);
  }
  return Math.ceil(totalSeats * fraction - 1e-9);
}

export interface TerenaRegulationReviewRule {
  allowed: boolean;
  requiresAssemblyReview: boolean;
  immediateEffect: boolean;
  annulFraction: number;
}

export function terenaRegulationReviewRule(
  order: ConstitutionalOrderState,
  kind: TerenaExecutiveRegulationKind
): TerenaRegulationReviewRule {
  const authority = terenaExecutiveAuthorityRule(order);
  if (kind === "directive") {
    return {
      allowed: true,
      requiresAssemblyReview: false,
      immediateEffect: true,
      annulFraction: authority.assemblyRegulationAnnulmentFraction,
    };
  }
  if (kind === "minor_regulation" && !authority.minorRegulationsAllowed) {
    return {
      allowed: false,
      requiresAssemblyReview: false,
      immediateEffect: false,
      annulFraction: authority.assemblyRegulationAnnulmentFraction,
    };
  }
  const requiresAssemblyReview =
    kind === "major_regulation"
      ? authority.majorRegulationsRequireAssemblyCoApproval ||
        !authority.regulationsTakeImmediateEffect
      : !authority.regulationsTakeImmediateEffect;
  return {
    allowed: true,
    requiresAssemblyReview,
    immediateEffect: !requiresAssemblyReview,
    annulFraction: authority.assemblyRegulationAnnulmentFraction,
  };
}

export function terenaRegulationReviewEndsTurn(issuedTurn: number): number {
  if (!Number.isSafeInteger(issuedTurn) || issuedTurn < 1) {
    throw new Error("Regulation issuance requires a positive integer turn");
  }
  return issuedTurn + TERENA_REGULATION_REVIEW_TURNS;
}

export interface TerenaTreatyProcedure {
  requiresAssemblyApproval: boolean;
  seatsRequired: number;
  votingStartsTurn: number | null;
  votingEndsTurn: number | null;
}

export function terenaTreatyProcedure(
  order: ConstitutionalOrderState,
  totalSeats: number,
  openedTurn: number
): TerenaTreatyProcedure {
  if (!Number.isSafeInteger(openedTurn) || openedTurn < 1) {
    throw new Error("Treaty proposal requires a positive integer turn");
  }
  const rule = terenaTreatyApprovalRule(order);
  const requiresAssemblyApproval =
    rule.requiresAssemblyApproval && rule.assemblySeatFraction > 0 && !rule.executiveAlone;
  if (!requiresAssemblyApproval) {
    return {
      requiresAssemblyApproval: false,
      seatsRequired: 0,
      votingStartsTurn: null,
      votingEndsTurn: null,
    };
  }
  return {
    requiresAssemblyApproval: true,
    seatsRequired: terenaSeatThreshold(totalSeats, rule.assemblySeatFraction),
    votingStartsTurn: openedTurn,
    votingEndsTurn: openedTurn + TERENA_TREATY_REVIEW_TURNS,
  };
}

export interface TerenaChamberVoterSeat {
  identity: string;
  seats: number;
}

export interface TerenaChamberVoteEntry {
  choice: string;
}

export interface TerenaChamberTallyResult {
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

/** Seat-weighted roll call over the live Assembly roster. */
export function tallyTerenaChamberVotes(input: {
  voterSeats: readonly TerenaChamberVoterSeat[];
  votes: Readonly<Record<string, TerenaChamberVoteEntry | undefined>>;
  forChoice: string;
  againstChoice: string;
  seatsRequired: number;
}): TerenaChamberTallyResult {
  const seatsByIdentity = new Map<string, number>();
  for (const row of input.voterSeats) {
    if (!row.identity || !Number.isSafeInteger(row.seats) || row.seats <= 0) continue;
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
    else if (vote.choice === input.forChoice) {
      seatsFor += seats;
      ballotsFor += 1;
    } else if (vote.choice === input.againstChoice) {
      seatsAgainst += seats;
      ballotsAgainst += 1;
    } else if (vote.choice === "abstain") {
      seatsAbstain += seats;
      ballotsAbstain += 1;
    } else continue;
    votesCast += 1;
  }
  const seatsRequired = Math.max(
    0,
    Math.min(totalSeats || input.seatsRequired, input.seatsRequired)
  );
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

export function usableStance(
  stance: TerenaPolicyStance | null | undefined
): TerenaPolicyStance | null {
  if (!stance) return null;
  if (typeof stance.economic !== "number" || !Number.isFinite(stance.economic)) return null;
  if (typeof stance.social !== "number" || !Number.isFinite(stance.social)) return null;
  return stance;
}

export function stanceDistance(a: TerenaPolicyStance, b: TerenaPolicyStance): number {
  return Math.abs(a.economic - b.economic) + Math.abs(a.social - b.social);
}

function sameParty(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a !== "independent" && a === b;
}

export function terenaRegulationNpcChoice(input: {
  nppParty: string;
  presidentParty?: string | null;
  issuerParty?: string | null;
  nppStance?: TerenaPolicyStance | null;
  issuerStance?: TerenaPolicyStance | null;
}): TerenaRegulationVoteChoice {
  if (
    sameParty(input.nppParty, input.issuerParty) ||
    sameParty(input.nppParty, input.presidentParty)
  ) {
    return "uphold";
  }
  const voter = usableStance(input.nppStance);
  const issuer = usableStance(input.issuerStance);
  if (voter && issuer) {
    const distance = stanceDistance(voter, issuer);
    if (distance >= 4) return "annul";
    if (distance <= 2) return "uphold";
    return "abstain";
  }
  return input.nppParty === "independent" ? "abstain" : "annul";
}

export function terenaTreatyNpcChoice(input: {
  nppParty: string;
  presidentParty?: string | null;
  category: TerenaTreatyCategory;
  nppStance?: TerenaPolicyStance | null;
  presidentStance?: TerenaPolicyStance | null;
}): TerenaTreatyVoteChoice {
  if (sameParty(input.nppParty, input.presidentParty)) return "ratify";
  const voter = usableStance(input.nppStance);
  const president = usableStance(input.presidentStance);
  if (voter && president) {
    const distance = stanceDistance(voter, president);
    if (distance <= 3) return "ratify";
    if (distance >= 7) return "reject";
    return "abstain";
  }
  if (input.nppParty === "independent") return "abstain";
  return input.category === "cooperation" ? "abstain" : "reject";
}

export function terenaCabinetFormationAllowsAppointment(order: ConstitutionalOrderState): {
  allowed: boolean;
  reason: string | null;
} {
  const formation = terenaCabinetFormationRule(order);
  if (!formation.presidentSelectsMinisters) {
    return {
      allowed: false,
      reason: "The constitutional order does not let the President select ministers directly.",
    };
  }
  if (formation.ministersRestrictedToPluralityParty) {
    return {
      allowed: false,
      reason: "The constitutional order assigns ministers through a party slate.",
    };
  }
  return { allowed: true, reason: null };
}

export function terenaCabinetRemovalNeedsConfirmation(order: ConstitutionalOrderState): boolean {
  return terenaCabinetFormationRule(order).presidentialDismissalNeedsConfirmation;
}

export interface TerenaMinisterCandidate {
  id: string;
  name: string;
  party: string;
  isNPP: boolean;
  influence: number;
  favorability: number;
  loyalty: number;
  ambition: number;
  currentOfficeType?: string | null;
  retired?: boolean;
}

function clampScore(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Deterministic ranking for an NPC President filling a vacant ministry. */
export function rankTerenaNpcMinisterCandidates(input: {
  presidentParty?: string | null;
  candidates: readonly TerenaMinisterCandidate[];
}): TerenaMinisterCandidate[] {
  return [...input.candidates]
    .filter((candidate) => {
      if (candidate.retired === true) return false;
      if (
        candidate.currentOfficeType &&
        ["parliamentaryCabinet", "terCabinet", "president"].includes(candidate.currentOfficeType)
      ) {
        return false;
      }
      return true;
    })
    .map((candidate) => {
      let score = 0;
      if (sameParty(candidate.party, input.presidentParty)) score += 35;
      else if (candidate.party !== "independent") score += 2;
      score += clampScore(candidate.influence) * 0.35;
      score += clampScore(candidate.favorability) * 0.25;
      score += clampScore(candidate.loyalty) * 0.2;
      score += clampScore(candidate.ambition) * 0.1;
      return { candidate, score };
    })
    .sort((a, b) => b.score - a.score || a.candidate.id.localeCompare(b.candidate.id))
    .map((row) => row.candidate);
}

export function terenaCabinetVacancyReady(input: {
  turn: number;
  sinceTurn: number | null;
}): boolean {
  if (!Number.isSafeInteger(input.turn) || input.turn < 1) return false;
  if (input.sinceTurn === null) return true;
  return input.turn >= input.sinceTurn + TERENA_CABINET_VACANCY_GRACE_TURNS;
}

export interface TerenaNpcMinisterActionDraft {
  kind: "directive" | "minor_regulation";
  title: string;
  text: string;
  legalBasis: string;
}

export function decideTerenaNpcMinisterAction(input: {
  positionId: string;
  positionName: string;
  turn: number;
  lastActionTurn: number | null;
  approvalRating: number | null;
  activeDirectives: number;
  cycle?: number;
  /** When false, the minister issues a directive instead of a regulation. */
  minorRegulationAllowed?: boolean;
}): TerenaNpcMinisterActionDraft | null {
  if (!Number.isSafeInteger(input.turn) || input.turn < 1) return null;
  if (
    input.lastActionTurn !== null &&
    input.turn - input.lastActionTurn < TERENA_NPC_ACTION_COOLDOWN_TURNS
  ) {
    return null;
  }
  if (input.activeDirectives >= TERENA_DIRECTIVE_MAX_ACTIVE) return null;
  const lowApproval =
    typeof input.approvalRating === "number" &&
    Number.isFinite(input.approvalRating) &&
    input.approvalRating < 42;
  const cycle = Number.isFinite(input.cycle) ? (input.cycle as number) : input.turn;
  const scheduledKind: "directive" | "minor_regulation" =
    cycle > 0 && cycle % 4 === 0 ? "minor_regulation" : "directive";
  const kind: "directive" | "minor_regulation" =
    scheduledKind === "minor_regulation" && input.minorRegulationAllowed === false
      ? "directive"
      : scheduledKind;
  if (kind === "minor_regulation") {
    return {
      kind,
      title: lowApproval
        ? `${input.positionName} service standards regulation`
        : `${input.positionName} administrative standards regulation`,
      text: lowApproval
        ? `The ${input.positionName} sets clear service standards for permits, benefits and public requests, with a public register of decisions and monthly reporting of delays. It uses existing appropriations and remains subject to Assembly review and law.`
        : `The ${input.positionName} sets processing standards for routine administrative decisions, publishes service targets and keeps a public register of exceptions. It uses existing appropriations and remains subject to Assembly review and law.`,
      legalBasis: "Constitution and applicable ministerial authority",
    };
  }
  return {
    kind,
    title: lowApproval
      ? `${input.positionName} service continuity directive`
      : `${input.positionName} administrative priorities directive`,
    text: lowApproval
      ? `The ${input.positionName} directs officials to review front-line service delivery, publish a short progress record and report exceptions to the Cabinet. This directive uses existing appropriations and legal authority.`
      : `The ${input.positionName} directs officials to review processing times, publish a short progress record and report exceptions to the Cabinet. This directive uses existing appropriations and legal authority.`,
    legalBasis: "Constitution and applicable ministerial authority",
  };
}

export function shouldDesignateTerenaNpcPriority(input: {
  turn: number;
  lastPriorityTurn: number | null;
  usedThisYear: number;
  limit?: number;
}): boolean {
  if (!Number.isSafeInteger(input.turn) || input.turn < 1) return false;
  const limit = input.limit ?? 3;
  if (!Number.isSafeInteger(input.usedThisYear) || input.usedThisYear < 0) return false;
  if (input.usedThisYear >= limit) return false;
  if (
    input.lastPriorityTurn !== null &&
    input.turn - input.lastPriorityTurn < TERENA_NPC_PRIORITY_COOLDOWN_TURNS
  ) {
    return false;
  }
  return true;
}
