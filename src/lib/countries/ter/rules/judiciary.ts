/**
 * Pure Terena Constitutional Court rules.
 *
 * Nine Justices are appointed by the President and confirmed by three fifths
 * of the National Assembly. They serve one nonrenewable term, may hold no
 * party membership while serving, and exercise the review power set by the
 * operative constitutional order.
 */
import type { JudicialReviewMode } from "./constitutionalOrder";
import { addCivilYears } from "./assemblyLifecycle";

export const TERENA_COURT_SEATS = 9 as const;
export const TERENA_COURT_CHIEF_SEAT = 0;
export const TERENA_JUSTICE_CONFIRMATION_FRACTION = 0.6;
export const TERENA_JUSTICE_MIN_QUORUM = 5;

export const TERENA_JUSTICE_INCOMPATIBLE_OFFICES = [
  "president",
  "terAssembly",
  "speaker",
  "governor",
  "constitutional_court_justice",
  "minister_of_foreign_affairs",
  "minister_of_finance",
  "minister_of_defence",
  "minister_of_justice",
  "minister_of_interior",
  "minister_of_economy",
  "minister_of_labour",
  "minister_of_health",
  "minister_of_education",
  "minister_of_transport",
  "minister_of_energy",
  "minister_of_agriculture",
  "mayor",
] as const;

export type TerenaJusticeReviewGround = "manifest" | "proportionality" | "competence" | "procedure";

export type TerenaCourtCaseKind =
  "constitutional_review" | "competence_dispute" | "emergency_review" | "impeachment";

export type TerenaJusticeCaseVote = "strike" | "uphold" | "recuse";

export interface TerenaJusticeReviewOutcome {
  decision: "strike" | "uphold" | "advisory_strike" | "advisory_uphold" | "no_ruling";
  binding: boolean;
  invalidatesChallengedAct: boolean;
  assemblyCanDisregard: boolean;
  requiresConstitutionalAmendmentToRevive: boolean;
  mode: JudicialReviewMode;
  seatedJustices: number;
  participatingJustices: number;
  strikeVotes: number;
  upholdVotes: number;
  reason: string;
}

export function terenaCourtSeatId(seatIndex: number): string {
  if (!Number.isSafeInteger(seatIndex) || seatIndex < 0 || seatIndex >= TERENA_COURT_SEATS)
    throw new Error("Unknown Constitutional Court seat");
  return `OFFICE_COURT_SEAT_${seatIndex}`;
}

export function terenaCourtSeatTitle(seatIndex: number): string {
  if (seatIndex === TERENA_COURT_CHIEF_SEAT) return "Chief Justice of the Constitutional Court";
  if (!Number.isSafeInteger(seatIndex) || seatIndex < 0 || seatIndex >= TERENA_COURT_SEATS)
    throw new Error("Unknown Constitutional Court seat");
  return "Justice of the Constitutional Court";
}

export function terenaJusticeConfirmationSeats(totalSeats = 420): number {
  if (!Number.isSafeInteger(totalSeats) || totalSeats < 1)
    throw new Error("Confirmation requires a positive Assembly seat total");
  return Math.ceil(totalSeats * TERENA_JUSTICE_CONFIRMATION_FRACTION);
}

export function terenaJusticeTermEnd(appointedDate: string, termYears: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(appointedDate))
    throw new Error("Invalid judicial appointment date");
  if (!Number.isSafeInteger(termYears) || termYears < 1 || termYears > 30)
    throw new Error("Invalid judicial term length");
  return addCivilYears(appointedDate, termYears);
}

export function terenaJusticeNomineeGaps(input: {
  party?: string | null;
  retired?: boolean;
  activeOffices?: readonly string[];
  cabinetPositionIds?: readonly string[];
}): { eligible: boolean; gaps: string[] } {
  const gaps: string[] = [];
  if (input.retired) gaps.push("A retired political identity cannot be appointed to the Court");
  const party = (input.party ?? "independent").trim();
  if (party && party !== "independent" && party !== "nonpartisan")
    gaps.push("Judicial service requires no party membership while serving");
  const offices = [...(input.activeOffices ?? []), ...(input.cabinetPositionIds ?? [])];
  if (
    offices.some((office) =>
      (TERENA_JUSTICE_INCOMPATIBLE_OFFICES as readonly string[]).includes(office)
    )
  )
    gaps.push(
      "An incompatible elected or ministerial office must end before judicial service begins"
    );
  return { eligible: gaps.length === 0, gaps };
}

export function terenaJusticeTermExpired(input: { termEnds: string; civilDate: string }): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.termEnds) || !/^\d{4}-\d{2}-\d{2}$/.test(input.civilDate))
    throw new Error("Invalid judicial term comparison dates");
  return input.civilDate >= input.termEnds;
}

/**
 * Resolve a constitutional case. Strong and standard review bind public bodies;
 * deferential review reaches only manifest breaches; legislative finality is
 * advisory only and never invalidates an act.
 */
export function terenaJusticeReviewOutcome(input: {
  mode: JudicialReviewMode;
  seatedJustices: number;
  votes: readonly { justiceIdentity: string; vote: TerenaJusticeCaseVote }[];
  ground: TerenaJusticeReviewGround;
  kind: TerenaCourtCaseKind;
}): TerenaJusticeReviewOutcome {
  if (!Number.isSafeInteger(input.seatedJustices) || input.seatedJustices < 0)
    throw new Error("Invalid number of seated Justices");
  const seen = new Set<string>();
  let strikeVotes = 0;
  let upholdVotes = 0;
  for (const ballot of input.votes) {
    if (!ballot.justiceIdentity || seen.has(ballot.justiceIdentity))
      throw new Error("Judicial case votes must have distinct justice identities");
    seen.add(ballot.justiceIdentity);
    if (ballot.vote === "strike") strikeVotes += 1;
    else if (ballot.vote === "uphold") upholdVotes += 1;
  }
  const participating = strikeVotes + upholdVotes;
  const quorum = Math.min(TERENA_JUSTICE_MIN_QUORUM, input.seatedJustices);
  const base = {
    mode: input.mode,
    seatedJustices: input.seatedJustices,
    participatingJustices: participating,
    strikeVotes,
    upholdVotes,
  };
  if (quorum < 1 || participating < quorum) {
    return {
      ...base,
      decision: "no_ruling",
      binding: false,
      invalidatesChallengedAct: false,
      assemblyCanDisregard: false,
      requiresConstitutionalAmendmentToRevive: false,
      reason: "The Court lacks a quorum of participating Justices.",
    };
  }
  if (input.mode === "legislative_finality") {
    const advisoryStrike = strikeVotes > upholdVotes;
    return {
      ...base,
      decision: advisoryStrike ? "advisory_strike" : "advisory_uphold",
      binding: false,
      invalidatesChallengedAct: false,
      assemblyCanDisregard: true,
      requiresConstitutionalAmendmentToRevive: false,
      reason: advisoryStrike
        ? "The Court advises that the act is unconstitutional, but its opinion is not binding."
        : "The Court advises that the act is constitutional; the opinion is not binding.",
    };
  }
  if (input.mode === "deferential_review" && input.ground !== "manifest") {
    return {
      ...base,
      decision: "uphold",
      binding: true,
      invalidatesChallengedAct: false,
      assemblyCanDisregard: false,
      requiresConstitutionalAmendmentToRevive: false,
      reason: "Deferential review reaches only a clear manifest constitutional breach.",
    };
  }
  const strikeThreshold =
    input.kind === "impeachment"
      ? Math.ceil(participating * (2 / 3))
      : input.mode === "deferential_review"
        ? Math.ceil(participating * (2 / 3))
        : Math.floor(participating / 2) + 1;
  const strike = strikeVotes > upholdVotes && strikeVotes >= strikeThreshold;
  const strong = input.mode === "strong_review";
  return {
    ...base,
    decision: strike ? "strike" : "uphold",
    binding: true,
    invalidatesChallengedAct: strike,
    assemblyCanDisregard: false,
    requiresConstitutionalAmendmentToRevive: strike,
    reason: strike
      ? strong
        ? "The challenged act is invalid and cannot be revived by ordinary legislation."
        : "The challenged act is invalidated by the Court's binding judgment."
      : "The challenged act survives constitutional review.",
  };
}
