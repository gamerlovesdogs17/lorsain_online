import { describe, expect, it } from "vitest";
import { getPartyById } from "./parties";
import {
  leadershipChallengeEligibilityCopy,
  membersMayChallengeLeadership,
  membersMayChallengeLeadershipByCanonId,
} from "./leadership-challenge";

describe("leadership challenge eligibility", () => {
  it("allows Civic Reform members to challenge", () => {
    const cr = getPartyById("PARTY_CR");
    expect(cr).toBeTruthy();
    expect(membersMayChallengeLeadership(cr!)).toBe(true);
    expect(membersMayChallengeLeadershipByCanonId("PARTY_CR")).toBe(true);
    expect(leadershipChallengeEligibilityCopy(cr!)).toMatch(/challenge/i);
  });

  it("blocks independent aggregate member challenges", () => {
    const ind = getPartyById("PARTY_IND");
    expect(ind).toBeTruthy();
    expect(membersMayChallengeLeadership(ind!)).toBe(false);
  });
});
