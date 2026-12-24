/**
 * Pure rules for bounded NPC judicial agency: candidate eligibility and
 * ranking for Court vacancies, nominee quality, and Assembly confirmation
 * voting. All functions are synchronous and take plain data.
 */
import { TERENA_JUSTICE_INCOMPATIBLE_OFFICES } from "@/lib/countries/ter/rules/judiciary";

export interface NpcJusticeStance {
  economic: number;
  social: number;
}

export interface NpcJusticeNomineeCandidate {
  id: string;
  name: string;
  party?: string | null;
  retired?: boolean;
  currentOfficeType?: string | null;
  background?: string | null;
  favorability?: number;
  politicalInfluence?: number;
}

export type NpcJusticeConfirmationVote = "for" | "against" | "abstain";

const CABINET_OFFICE_TYPES = new Set(["parliamentaryCabinet", "terCabinet"]);
const INCOMPATIBLE_OFFICE_TYPES = new Set<string>(TERENA_JUSTICE_INCOMPATIBLE_OFFICES);

const BACKGROUND_QUALITY: Readonly<Record<string, number>> = {
  law: 85,
  "civil service": 68,
  academia: 66,
  "local government": 62,
  medicine: 60,
  education: 60,
  "nonprofit/advocacy": 58,
  "journalism/media": 58,
  business: 55,
  unions: 55,
  "military/veteran": 55,
  agriculture: 50,
};

function finite(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizedParty(party: string | null | undefined): string {
  const trimmed = (party ?? "").trim();
  return trimmed || "independent";
}

function sameParty(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizedParty(a);
  const right = normalizedParty(b);
  return left !== "independent" && left !== "nonpartisan" && left === right;
}

function usableStance(stance: NpcJusticeStance | null | undefined): NpcJusticeStance | null {
  if (!stance) return null;
  if (typeof stance.economic !== "number" || !Number.isFinite(stance.economic)) return null;
  if (typeof stance.social !== "number" || !Number.isFinite(stance.social)) return null;
  return stance;
}

function stanceDistance(a: NpcJusticeStance, b: NpcJusticeStance): number {
  return Math.abs(a.economic - b.economic) + Math.abs(a.social - b.social);
}

/** Judicial service requires a nonpartisan identity and no incompatible office. */
export function isEligibleNpcJusticeNominee(candidate: NpcJusticeNomineeCandidate): boolean {
  if (candidate.retired === true) return false;
  const party = normalizedParty(candidate.party);
  if (party !== "independent" && party !== "nonpartisan") return false;
  const office = candidate.currentOfficeType?.trim();
  if (!office) return true;
  return !CABINET_OFFICE_TYPES.has(office) && !INCOMPATIBLE_OFFICE_TYPES.has(office);
}

/**
 * Perceived qualification for a Court nomination in [0, 100]. Legal practice
 * carries the strongest signal; standing and public regard adjust the score.
 */
export function npcJusticeNomineeQuality(candidate: NpcJusticeNomineeCandidate): number {
  const base = candidate.background ? (BACKGROUND_QUALITY[candidate.background] ?? 50) : 50;
  const favorability = finite(candidate.favorability, 50);
  const influence = finite(candidate.politicalInfluence, 10);
  const adjusted = base + (favorability - 50) * 0.2 + (influence - 10) * 0.05;
  return Math.round(clamp(adjusted, 0, 100));
}

/** Deterministic ranking of eligible nominees, best qualified first. */
export function rankNpcJusticeNominees(
  candidates: readonly NpcJusticeNomineeCandidate[]
): NpcJusticeNomineeCandidate[] {
  return candidates
    .filter(isEligibleNpcJusticeNominee)
    .map((candidate) => ({
      candidate,
      quality: npcJusticeNomineeQuality(candidate),
      favorability: finite(candidate.favorability, 50),
      influence: finite(candidate.politicalInfluence, 10),
    }))
    .sort(
      (a, b) =>
        b.quality - a.quality ||
        b.favorability - a.favorability ||
        b.influence - a.influence ||
        a.candidate.id.localeCompare(b.candidate.id)
    )
    .map((row) => row.candidate);
}

/**
 * Assembly confirmation vote for an NPC member. The President's party supports
 * a qualified nominee; other members weigh perceived qualification against the
 * nominee's distance from their own policy stance, and independent members
 * defer to qualification.
 */
export function npcJusticeConfirmationChoice(input: {
  voterParty?: string | null;
  presidentParty?: string | null;
  voterStance?: NpcJusticeStance | null;
  nomineeStance?: NpcJusticeStance | null;
  nomineeQuality: number;
}): NpcJusticeConfirmationVote {
  const voterParty = normalizedParty(input.voterParty);
  const quality = clamp(finite(input.nomineeQuality, 50), 0, 100);
  if (sameParty(voterParty, input.presidentParty)) return "for";
  if (voterParty === "independent" || voterParty === "nonpartisan") {
    if (quality >= 55) return "for";
    if (quality >= 45) return "abstain";
    return "against";
  }
  const voter = usableStance(input.voterStance);
  const nominee = usableStance(input.nomineeStance);
  if (voter && nominee) {
    const distance = stanceDistance(voter, nominee);
    if (quality >= 75) {
      if (distance <= 6) return "for";
      if (distance <= 8) return "abstain";
      return "against";
    }
    if (quality >= 60) {
      if (distance <= 4) return "for";
      if (distance <= 6) return "abstain";
      return "against";
    }
    if (distance <= 2) return "for";
    if (distance <= 4) return "abstain";
    return "against";
  }
  if (quality >= 65) return "for";
  if (quality >= 50) return "abstain";
  return "against";
}
