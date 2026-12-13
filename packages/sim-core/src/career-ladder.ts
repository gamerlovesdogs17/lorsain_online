/**
 * Terena career ladder decisions — adapted from A House Divided NPP career ladder
 * (`src/lib/nppAutonomy/v6/rules/careerLadder.ts` @ 10b65b6c).
 *
 * AHD uses ambition + influence/favorability strength against US seniority primaries.
 * Lorsain maps the same idea onto Terena offices: unelected → Assembly → leadership /
 * ministry → presidential ambition, without importing American primary mechanics.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */

/** Ambition (0–1) needed before an NPC abandons a safe Assembly seat to climb. */
export const CAREER_AMBITION_MIN = 0.7;

/** Composite strength (0–1) needed to attempt a climb. */
export const CAREER_STRENGTH_MIN = 0.55;

export type TerenaOfficeSeniority =
  | "none"
  | "assembly"
  | "party_officer"
  | "minister"
  | "speaker"
  | "president";

const SENIORITY_RANK: Record<TerenaOfficeSeniority, number> = {
  none: 0,
  assembly: 1,
  party_officer: 2,
  minister: 3,
  speaker: 4,
  president: 5,
};

export function officeSeniorityRank(office: TerenaOfficeSeniority): number {
  return SENIORITY_RANK[office] ?? 0;
}

/** Candidate strength from public-ish signals (not hidden electoral truth). */
export function npcCareerStrength(input: {
  ambition: number;
  partyLoyalty: number;
  /** Rough public standing 0–1 if known; else omit */
  recognition?: number | null;
  /** Held office seniority bonus */
  office?: TerenaOfficeSeniority;
}): number {
  const recognition = typeof input.recognition === "number" ? input.recognition : 0.35;
  const officeBoost = (SENIORITY_RANK[input.office ?? "none"] / 5) * 0.25;
  const raw =
    input.ambition * 0.35 + input.partyLoyalty * 0.15 + recognition * 0.25 + officeBoost;
  return Math.max(0, Math.min(1, Number(raw.toFixed(4))));
}

export function isCareerClimber(input: {
  ambition: number;
  strength: number;
}): boolean {
  return input.ambition >= CAREER_AMBITION_MIN && input.strength >= CAREER_STRENGTH_MIN;
}

/**
 * Pick the most senior open opportunity above the current office.
 * Ties broken by stable id string (deterministic).
 */
export function pickCareerStep<T extends { id: string }>(
  current: TerenaOfficeSeniority,
  options: readonly T[],
  seniorityOf: (option: T) => TerenaOfficeSeniority,
): T | null {
  const currentRank = officeSeniorityRank(current);
  let best: T | null = null;
  let bestRank = currentRank;
  for (const option of options) {
    const rank = officeSeniorityRank(seniorityOf(option));
    if (rank <= currentRank) continue;
    if (
      !best ||
      rank > bestRank ||
      (rank === bestRank && option.id < best.id)
    ) {
      best = option;
      bestRank = rank;
    }
  }
  return best;
}

export type CareerIntent =
  | "hold"
  | "seek_assembly"
  | "seek_party_office"
  | "seek_ministry"
  | "seek_presidency"
  | "retire_consider";

/** Explainable intent from profile + office — no hidden election probabilities. */
export function careerIntent(input: {
  ambition: number;
  strength: number;
  office: TerenaOfficeSeniority;
  ageYears?: number | null;
}): CareerIntent {
  if (typeof input.ageYears === "number" && input.ageYears >= 72 && input.ambition < 0.45) {
    return "retire_consider";
  }
  if (input.office === "president") return "hold";
  if (!isCareerClimber({ ambition: input.ambition, strength: input.strength })) {
    if (input.office === "none" && input.ambition >= 0.4) return "seek_assembly";
    return "hold";
  }
  if (input.office === "none") return "seek_assembly";
  if (input.office === "assembly") {
    return input.ambition >= 0.85 ? "seek_presidency" : "seek_party_office";
  }
  if (input.office === "party_officer" || input.office === "minister") {
    return input.ambition >= 0.8 ? "seek_presidency" : "seek_ministry";
  }
  if (input.office === "speaker") return "seek_presidency";
  return "hold";
}
