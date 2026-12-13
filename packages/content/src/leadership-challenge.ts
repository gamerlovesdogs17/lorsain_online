import { getPartyById, type CanonParty } from "./parties";
import { getNominationRule } from "./party-rules";

/**
 * Parties whose leadership is membership- or delegate-elected may be challenged
 * by ordinary members without the incumbent's permission.
 * Independent aggregates and closed-caucus / none electorates stay leader-gated.
 */
export function membersMayChallengeLeadership(party: CanonParty): boolean {
  const rule = getNominationRule(party);
  return rule.leadershipElectorate === "members" || rule.leadershipElectorate === "delegates";
}

export function membersMayChallengeLeadershipByCanonId(canonId: string): boolean {
  const party = getPartyById(canonId);
  if (!party) return false;
  return membersMayChallengeLeadership(party);
}

/** Minimum real days between member-initiated challenges for the same party. */
export const LEADERSHIP_CHALLENGE_COOLDOWN_DAYS = 14;

/** Human-readable eligibility copy for party leadership UI. */
export function leadershipChallengeEligibilityCopy(party: CanonParty): string {
  const rule = getNominationRule(party);
  if (rule.leadershipElectorate === "none") {
    return "This organization does not run internal leadership contests.";
  }
  if (membersMayChallengeLeadership(party)) {
    return `Eligible members may challenge the current leader under ${rule.label}. Preparing a contest is allowed while the world is paused; ballots open after launch. Challenges are limited to one every ${LEADERSHIP_CHALLENGE_COOLDOWN_DAYS} days.`;
  }
  return `Leadership contests for this party are called by the sitting leader (${rule.label}). Members may still open a contest if the leadership office is vacant.`;
}
