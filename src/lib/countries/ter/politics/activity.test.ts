import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { defaultTerenaPoliticalProfile } from "./activity";

const baseNpp = {
  _id: new ObjectId(),
  party: "1",
  homeState: "P01",
  personality: { loyalty: 55, ambition: 65, stubbornness: 35 },
  currentOffice: null,
  policies: {} as never,
};

describe("Terena NPC political profile", () => {
  it("keeps policy priorities empty when the NPP's positions are unknown", () => {
    const profile = defaultTerenaPoliticalProfile(baseNpp);
    expect(profile.policyPriorities).toEqual([]);
    expect(profile.ambitions).toContain("party_leadership");
    expect(profile.institutionalLoyalty).toBeGreaterThanOrEqual(0);
    expect(profile.factionLoyalty).toBeGreaterThanOrEqual(0);
  });

  it("derives priorities from known positions and records a bounded ambition", () => {
    const profile = defaultTerenaPoliticalProfile({
      ...baseNpp,
      policies: { economic: -3, social: 2 },
    });
    expect(profile.policyPriorities).toContain("ISS_LABOR");
    expect(profile.policyPriorities).toContain("ISS_LIBERTY");
    expect(profile.ambitions.length).toBeLessThanOrEqual(5);
    expect(profile.memories).toEqual([]);
    expect(profile.recentActivities).toEqual([]);
  });

  it("does not treat partial policy positions as known", () => {
    const profile = defaultTerenaPoliticalProfile({
      ...baseNpp,
      policies: { economic: -3 } as never,
    });
    expect(profile.policyPriorities).toEqual([]);
  });
});
