export interface NpcSlateCandidateFacts {
  id: string;
  isIncumbentInDistrict?: boolean;
  homeProvinceInDistrict?: boolean;
  politicalInfluence?: number;
  favorability?: number;
  ambition?: number;
}

function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function slateCandidateScore(candidate: NpcSlateCandidateFacts): number {
  return (
    (candidate.isIncumbentInDistrict ? 100 : 0) +
    (candidate.homeProvinceInDistrict ? 20 : 0) +
    clamp(finite(candidate.politicalInfluence), 0, 100) * 0.25 +
    clamp(finite(candidate.favorability, 50), 0, 100) * 0.1 +
    clamp(finite(candidate.ambition, 50), 0, 100) * 0.05
  );
}

/** Rank eligible party members for a district slate, with sitting members first. */
export function rankNpcSlateCandidates<T extends NpcSlateCandidateFacts>(
  candidates: readonly T[]
): T[] {
  return [...candidates].sort(
    (a, b) => slateCandidateScore(b) - slateCandidateScore(a) || a.id.localeCompare(b.id)
  );
}

/** Keep each party's district board small enough to leave room for other parties. */
export function npcSlateTarget(input: {
  electionType: string;
  totalSeats: number;
  available: number;
}): number {
  const available = Math.max(0, Math.floor(finite(input.available)));
  const seats = Math.max(0, Math.floor(finite(input.totalSeats)));
  if (available === 0 || seats === 0) return 0;
  if (input.electionType === "special_terAssembly") return Math.min(1, available);
  const target = Math.max(1, Math.min(2, Math.ceil(seats / 2)));
  return Math.min(available, target);
}
