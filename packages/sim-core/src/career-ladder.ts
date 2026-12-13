/**
 * Terena career ladder decisions — adapted from A House Divided NPP career ladder
 * (`src/lib/nppAutonomy/v6/rules/careerLadder.ts` @ 10b65b6c).
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */

/** Ambition (0–1) needed before an NPC abandons a safe Assembly seat to climb. */
export const CAREER_AMBITION_MIN = 0.7;

/** Composite strength (0–1) needed to attempt a climb. */
export const CAREER_STRENGTH_MIN = 0.55;

/**
 * Political office seniority for Terena.
 * Multiple offices may be held; callers should resolve the *highest* rank.
 */
export type TerenaOfficeSeniority =
  | "none"
  | "party_officer"
  | "caucus_officer"
  | "assembly"
  | "caucus_leader"
  | "party_leader"
  | "minister"
  | "speaker"
  | "president";

const SENIORITY_RANK: Record<TerenaOfficeSeniority, number> = {
  none: 0,
  party_officer: 1,
  caucus_officer: 1,
  assembly: 2,
  caucus_leader: 3,
  party_leader: 4,
  minister: 5,
  speaker: 6,
  president: 7,
};

export function officeSeniorityRank(office: TerenaOfficeSeniority): number {
  return SENIORITY_RANK[office] ?? 0;
}

/** Highest rank among simultaneous offices. */
export function maxOfficeSeniority(
  offices: readonly TerenaOfficeSeniority[],
): TerenaOfficeSeniority {
  let best: TerenaOfficeSeniority = "none";
  for (const o of offices) {
    if (officeSeniorityRank(o) > officeSeniorityRank(best)) best = o;
  }
  return best;
}

export function npcCareerStrength(input: {
  ambition: number;
  partyLoyalty: number;
  recognition?: number | null;
  office?: TerenaOfficeSeniority;
}): number {
  const recognition = typeof input.recognition === "number" ? input.recognition : 0.35;
  const maxRank = Math.max(...Object.values(SENIORITY_RANK));
  const officeBoost = (SENIORITY_RANK[input.office ?? "none"] / maxRank) * 0.25;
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
  | "seek_caucus_leadership"
  | "seek_party_leadership"
  | "seek_ministry"
  | "seek_presidency"
  | "retire_consider";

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
  switch (input.office) {
    case "none":
    case "party_officer":
    case "caucus_officer":
      return "seek_assembly";
    case "assembly":
      if (input.ambition >= 0.88) return "seek_presidency";
      if (input.ambition >= 0.75) return "seek_party_leadership";
      return "seek_caucus_leadership";
    case "caucus_leader":
      return input.ambition >= 0.8 ? "seek_party_leadership" : "seek_ministry";
    case "party_leader":
      return input.ambition >= 0.82 ? "seek_presidency" : "seek_ministry";
    case "minister":
      return input.ambition >= 0.85 ? "seek_presidency" : "hold";
    case "speaker":
      return "seek_presidency";
    default:
      return "hold";
  }
}
