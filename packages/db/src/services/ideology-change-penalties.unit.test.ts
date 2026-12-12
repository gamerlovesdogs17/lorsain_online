import { describe, expect, it } from "vitest";
import {
  ideologyPenaltyFlagsFromMeta,
  maybeApplyPersonalIdeologyChangePenalty,
  maybeApplyPartyPlatformChangePenalty,
} from "./ideology-change-penalties";

describe("ideology change penalty flags", () => {
  it("defaults missing metadata to disabled", () => {
    expect(ideologyPenaltyFlagsFromMeta(undefined)).toEqual({
      personalIdeologyChangePenaltyEnabled: false,
      partyPlatformChangePenaltyEnabled: false,
    });
    expect(ideologyPenaltyFlagsFromMeta({})).toEqual({
      personalIdeologyChangePenaltyEnabled: false,
      partyPlatformChangePenaltyEnabled: false,
    });
  });

  it("enables only on explicit true", () => {
    expect(
      ideologyPenaltyFlagsFromMeta({
        personalIdeologyChangePenaltyEnabled: true,
        partyPlatformChangePenaltyEnabled: "yes",
      }),
    ).toEqual({
      personalIdeologyChangePenaltyEnabled: true,
      partyPlatformChangePenaltyEnabled: false,
    });
  });

  it("does not invent penalties when enabled but no mechanic exists", async () => {
    const personal = await maybeApplyPersonalIdeologyChangePenalty({
      meta: { personalIdeologyChangePenaltyEnabled: true },
      politicianId: "x",
      issueId: "ISS_LABOR",
      previous: 0.1,
      next: 0.9,
    });
    expect(personal.applied).toBe(false);
    expect(personal.reason).toBe("no_penalty_mechanic_implemented");

    const party = await maybeApplyPartyPlatformChangePenalty({
      meta: { partyPlatformChangePenaltyEnabled: true },
      partyId: "y",
      issueId: "ISS_LABOR",
      previous: 0.1,
      next: 0.9,
    });
    expect(party.applied).toBe(false);
  });

  it("short-circuits when disabled", async () => {
    const personal = await maybeApplyPersonalIdeologyChangePenalty({
      meta: {},
      politicianId: "x",
      issueId: "ISS_LABOR",
      previous: 0.1,
      next: 0.9,
    });
    expect(personal.reason).toBe("personal_ideology_change_penalty_disabled");
  });
});
