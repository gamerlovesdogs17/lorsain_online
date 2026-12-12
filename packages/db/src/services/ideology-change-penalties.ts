/**
 * Artificial ideology-change penalties (distinct from natural voter alignment).
 *
 * Audit (Phase 6.1): no political-capital, approval, credibility, cohesion, or
 * electoral haircut is currently applied when personal or party positions change.
 * Electorate rebuild after position edits is intentional simulation of holding a
 * position — not a change penalty.
 *
 * These helpers gate any future penalty math behind world metadata flags that
 * default to DISABLED (missing → false).
 */
import { readMeta, type Meta } from "./world-metadata";

export type IdeologyPenaltyFlags = {
  /** When true, apply artificial costs for changing personal positions. Default false. */
  personalIdeologyChangePenaltyEnabled: boolean;
  /** When true, apply artificial costs for changing official party platforms. Default false. */
  partyPlatformChangePenaltyEnabled: boolean;
};

export function ideologyPenaltyFlagsFromMeta(meta: Meta | unknown): IdeologyPenaltyFlags {
  const m = readMeta(meta);
  return {
    personalIdeologyChangePenaltyEnabled: m.personalIdeologyChangePenaltyEnabled === true,
    partyPlatformChangePenaltyEnabled: m.partyPlatformChangePenaltyEnabled === true,
  };
}

/**
 * Hook invoked after a personal position mutation.
 * Returns whether a penalty was applied (always false until a real mechanic exists).
 */
export async function maybeApplyPersonalIdeologyChangePenalty(_opts: {
  meta: Meta | unknown;
  politicianId: string;
  issueId: string;
  previous: number | null;
  next: number | null;
  /** Character creation / first-time set must never penalize. */
  isInitialSet?: boolean;
}): Promise<{ applied: false; reason: string }> {
  const flags = ideologyPenaltyFlagsFromMeta(_opts.meta);
  if (!flags.personalIdeologyChangePenaltyEnabled) {
    return { applied: false, reason: "personal_ideology_change_penalty_disabled" };
  }
  if (_opts.isInitialSet || _opts.previous == null) {
    return { applied: false, reason: "initial_or_unset_not_penalized" };
  }
  // No existing penalty calculation to preserve — do not invent one.
  return { applied: false, reason: "no_penalty_mechanic_implemented" };
}

export async function maybeApplyPartyPlatformChangePenalty(_opts: {
  meta: Meta | unknown;
  partyId: string;
  issueId: string;
  previous: number | null;
  next: number | null;
}): Promise<{ applied: false; reason: string }> {
  const flags = ideologyPenaltyFlagsFromMeta(_opts.meta);
  if (!flags.partyPlatformChangePenaltyEnabled) {
    return { applied: false, reason: "party_platform_change_penalty_disabled" };
  }
  // No existing penalty calculation to preserve — do not invent one.
  return { applied: false, reason: "no_penalty_mechanic_implemented" };
}
