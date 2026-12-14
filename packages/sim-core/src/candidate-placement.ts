/**
 * Strategic candidate strength ordering — adapted from A House Divided
 * `src/lib/nppAutonomy/v6/rules/candidatePlacement.ts` @ 10b65b6c.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 *
 * Terena uses ambition + party loyalty + recognition + office seniority instead
 * of AHD politicalInfluence/favorability. Placement never exposes hidden
 * electorate truth — only public organisational signals.
 */

import { officeSeniorityRank, type TerenaOfficeSeniority } from "./career-ladder";

export type CandidateStrengthInputs = {
  politicianId: string;
  ambition: number;
  partyLoyalty: number;
  recognition?: number | null;
  office?: TerenaOfficeSeniority;
};

export function npcCandidateStrength(npp: CandidateStrengthInputs): number {
  const recognition = typeof npp.recognition === "number" ? npp.recognition : 0.35;
  const officeBoost = (officeSeniorityRank(npp.office ?? "none") / 7) * 0.2;
  return (
    Math.max(0, Math.min(1, npp.ambition)) * 0.4 +
    Math.max(0, Math.min(1, npp.partyLoyalty)) * 0.2 +
    Math.max(0, Math.min(1, recognition)) * 0.2 +
    officeBoost
  );
}

/** Strongest first; ties broken by id for determinism. */
export function compareStrongestFirst(
  a: CandidateStrengthInputs,
  b: CandidateStrengthInputs,
): number {
  const diff = npcCandidateStrength(b) - npcCandidateStrength(a);
  if (diff !== 0) return diff;
  return a.politicianId < b.politicianId ? -1 : a.politicianId > b.politicianId ? 1 : 0;
}

/**
 * Prefer home constituency; otherwise leave unplaced (no spam into every seat).
 * Presidential seekers only match presidential races.
 */
export function electoralTargetFitsGoal(opts: {
  goalType: string;
  electionType: string | null | undefined;
  constituencyId: string | null | undefined;
  homeConstituencyId: string | null | undefined;
}): boolean {
  const et = (opts.electionType ?? "").toLowerCase();
  if (opts.goalType === "seek_presidency") {
    return et.includes("presidential") || et.includes("rcv");
  }
  if (
    opts.goalType === "seek_assembly" ||
    opts.goalType === "seek_office" ||
    opts.goalType === "seek_ministry" ||
    opts.goalType === "seek_party_leadership"
  ) {
    if (!(et.includes("assembly") || et.includes("stv"))) return false;
    if (!opts.homeConstituencyId) return false;
    return opts.constituencyId === opts.homeConstituencyId;
  }
  return false;
}

/** AHD COMPETITIVE_ORG_RATIO idea — weak parties prefer local races (already home-only). */
export const COMPETITIVE_ORG_RATIO = 0.75;

export function partyCompetitiveInRegion(
  partyOrganization: number | undefined,
  leadingOrganization: number | undefined,
): boolean {
  if (
    partyOrganization == null ||
    leadingOrganization == null ||
    !(leadingOrganization > 0)
  ) {
    return true;
  }
  return partyOrganization >= COMPETITIVE_ORG_RATIO * leadingOrganization;
}
