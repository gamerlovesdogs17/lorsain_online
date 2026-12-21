/**
 * Pure decision rules for bounded Terena NPC political activity.
 *
 * These helpers choose between existing native actions. They do not allocate
 * resources or add action points.
 */
export type TerenaPoliticalFallbackKind =
  "legislative_activity" | "policy_advocacy" | "faction_organizing" | "none";

export function terenaExistingLeadershipVoteStillActive(
  existingCandidateId: string | null | undefined,
  activeCandidateIds: readonly string[]
): boolean {
  return !!existingCandidateId && activeCandidateIds.includes(existingCandidateId);
}

export function terenaPoliticalFallbackKind(input: {
  isAssembly: boolean;
  hasPriority: boolean;
  hasOpenBills: boolean;
  hasBestFaction: boolean;
  roll: number;
}): TerenaPoliticalFallbackKind {
  if (input.isAssembly && input.hasPriority && input.hasOpenBills && input.roll < 34)
    return "legislative_activity";
  if (input.hasPriority && (input.roll < 67 || !input.hasBestFaction)) return "policy_advocacy";
  if (input.hasBestFaction) return "faction_organizing";
  return "none";
}
