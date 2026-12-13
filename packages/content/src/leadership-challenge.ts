import { getPartyById, type CanonParty } from "./parties";
import { getNominationRule } from "./party-rules";

/**
 * Parties whose leadership is membership- or delegate-elected may be challenged
 * by ordinary members without the incumbent's permission.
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

/**
 * Default member-challenge cooldown in active real-world hours.
 * 72h ≈ 3 in-game months under the 24 active hours = 1 month cadence.
 * Overridable via world metadata `leadershipChallengeCooldownHours` (0 = disabled).
 */
export const LEADERSHIP_CHALLENGE_COOLDOWN_HOURS_DEFAULT = 72;

/** @deprecated Use LEADERSHIP_CHALLENGE_COOLDOWN_HOURS_DEFAULT */
export const LEADERSHIP_CHALLENGE_COOLDOWN_DAYS = LEADERSHIP_CHALLENGE_COOLDOWN_HOURS_DEFAULT / 24;

export function normalizeLeadershipChallengeCooldownHours(raw: unknown): number {
  if (raw === 0 || raw === "0") return 0;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0) return LEADERSHIP_CHALLENGE_COOLDOWN_HOURS_DEFAULT;
  // Cap at 30 days equivalent of active hours to avoid absurd configs.
  return Math.min(30 * 24, Math.round(n));
}

export function leadershipChallengeEligibilityCopy(
  party: CanonParty,
  cooldownHours: number = LEADERSHIP_CHALLENGE_COOLDOWN_HOURS_DEFAULT,
): string {
  const rule = getNominationRule(party);
  if (rule.leadershipElectorate === "none") {
    return "This organization does not run internal leadership contests.";
  }
  if (membersMayChallengeLeadership(party)) {
    const cooldownBit =
      cooldownHours <= 0
        ? "There is no cooldown between member challenges."
        : `After a member challenge, wait ${cooldownHours} active real-world hours (paused time does not count) before opening another.`;
    return `Eligible members may challenge the current leader under ${rule.label}. Preparing a contest is allowed while the world is paused; ballots open after launch. ${cooldownBit} Vacancy contests are not subject to the challenge cooldown.`;
  }
  return `Leadership contests for this party are called by the sitting leader (${rule.label}). Members may still open a contest if the leadership office is vacant.`;
}

export function formatCooldownRemaining(remainingMs: number): string {
  const ms = Math.max(0, remainingMs);
  const totalMin = Math.ceil(ms / 60_000);
  if (totalMin <= 1) return "less than a minute of active time";
  if (totalMin < 60) return `${totalMin} active minute${totalMin === 1 ? "" : "s"}`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours < 48) {
    return mins > 0
      ? `${hours}h ${mins}m of active time`
      : `${hours} active hour${hours === 1 ? "" : "s"}`;
  }
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return remH > 0
    ? `${days}d ${remH}h of active time`
    : `${days} active day${days === 1 ? "" : "s"}`;
}
