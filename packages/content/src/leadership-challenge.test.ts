import { describe, expect, it } from "vitest";
import { getPartyById } from "./parties";
import {
  LEADERSHIP_CHALLENGE_COOLDOWN_HOURS_DEFAULT,
  formatCooldownRemaining,
  leadershipChallengeEligibilityCopy,
  membersMayChallengeLeadership,
  membersMayChallengeLeadershipByCanonId,
  normalizeLeadershipChallengeCooldownHours,
} from "./leadership-challenge";

describe("leadership challenge eligibility", () => {
  it("allows Civic Reform members to challenge", () => {
    const cr = getPartyById("PARTY_CR");
    expect(cr).toBeTruthy();
    expect(membersMayChallengeLeadership(cr!)).toBe(true);
    expect(membersMayChallengeLeadershipByCanonId("PARTY_CR")).toBe(true);
    expect(leadershipChallengeEligibilityCopy(cr!)).toMatch(/challenge/i);
    expect(leadershipChallengeEligibilityCopy(cr!)).toMatch(/72 active real-world hours/);
  });

  it("blocks independent aggregate member challenges", () => {
    const ind = getPartyById("PARTY_IND");
    expect(ind).toBeTruthy();
    expect(membersMayChallengeLeadership(ind!)).toBe(false);
  });

  it("defaults cooldown to 72 active hours and allows disable", () => {
    expect(LEADERSHIP_CHALLENGE_COOLDOWN_HOURS_DEFAULT).toBe(72);
    expect(normalizeLeadershipChallengeCooldownHours(undefined)).toBe(72);
    expect(normalizeLeadershipChallengeCooldownHours(0)).toBe(0);
    expect(normalizeLeadershipChallengeCooldownHours("0")).toBe(0);
    expect(normalizeLeadershipChallengeCooldownHours(48)).toBe(48);
    expect(normalizeLeadershipChallengeCooldownHours(9999)).toBe(30 * 24);
  });

  it("formats remaining active time for players", () => {
    expect(formatCooldownRemaining(30_000)).toMatch(/less than a minute/);
    expect(formatCooldownRemaining(90 * 60_000)).toMatch(/1h 30m/);
    expect(formatCooldownRemaining(72 * 60 * 60_000)).toMatch(/3 active days/);
  });

  it("explains disabled cooldown in eligibility copy", () => {
    const cr = getPartyById("PARTY_CR")!;
    expect(leadershipChallengeEligibilityCopy(cr, 0)).toMatch(/no cooldown/i);
    expect(leadershipChallengeEligibilityCopy(cr, 0)).toMatch(/Vacancy contests/i);
  });
});
