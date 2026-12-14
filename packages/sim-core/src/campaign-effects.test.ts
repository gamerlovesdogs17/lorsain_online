import { describe, expect, it } from "vitest";
import { applyCampaignEffectDetailed, normalizeSupport } from "./electorate";
import { campaignEffectProfile } from "./campaign-effects";

describe("differentiated campaign effects", () => {
  const base = {
    support: normalizeSupport({ a: 0.4, b: 0.35, c: 0.25 }),
    salience: 0.45,
    seed: 11,
  };

  it("fundraising barely moves support vs canvassing", () => {
    const raise = applyCampaignEffectDetailed(base, "a", "fundraise", 0, 1);
    const door = applyCampaignEffectDetailed(base, "a", "canvass", 0, 1);
    expect(door.supportBoost).toBeGreaterThan(raise.supportBoost);
    expect(raise.primaryPurpose.toLowerCase()).toContain("fund");
  });

  it("rallies raise salience more than canvassing", () => {
    const rally = applyCampaignEffectDetailed(base, "a", "rally", 0, 1);
    const door = applyCampaignEffectDetailed(base, "a", "canvass", 0, 1);
    expect(rally.salienceDelta).toBeGreaterThan(door.salienceDelta);
  });

  it("advertising carries recognition side-channel", () => {
    const ad = campaignEffectProfile("advertise");
    expect(ad.recognitionDelta).toBeGreaterThan(campaignEffectProfile("fundraise").recognitionDelta);
  });

  it("issue advocacy strengthens when salience is high", () => {
    const cold = applyCampaignEffectDetailed(base, "a", "issue_position", 0, 1);
    const hot = applyCampaignEffectDetailed({ ...base, salience: 0.9 }, "a", "issue_position", 0, 1);
    expect(hot.supportBoost).toBeGreaterThan(cold.supportBoost);
  });
});
