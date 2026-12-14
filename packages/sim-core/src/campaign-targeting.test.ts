import { describe, expect, it } from "vitest";
import { campaignTargetIntensity } from "./campaign-targeting";

describe("campaign-targeting", () => {
  it("rewards home canvassing in the home seat", () => {
    const home = campaignTargetIntensity({
      action: "canvass",
      geoScope: "home",
      inHomeConstituency: true,
      isNationalRace: false,
    });
    const away = campaignTargetIntensity({
      action: "canvass",
      geoScope: "home",
      inHomeConstituency: false,
      isNationalRace: false,
    });
    expect(home).toBeGreaterThan(away);
  });

  it("amplifies valid bloc focus on issue messaging", () => {
    const focused = campaignTargetIntensity({
      action: "issue_position",
      geoScope: "home",
      inHomeConstituency: true,
      isNationalRace: false,
      blocArchetype: "union_household",
      blocPresent: true,
    });
    const plain = campaignTargetIntensity({
      action: "issue_position",
      geoScope: "home",
      inHomeConstituency: true,
      isNationalRace: false,
    });
    expect(focused).toBeGreaterThan(plain);
  });

  it("penalises invented demographic targets", () => {
    const bad = campaignTargetIntensity({
      action: "canvass",
      geoScope: "home",
      inHomeConstituency: true,
      isNationalRace: false,
      blocArchetype: "made_up_bloc",
      blocPresent: false,
    });
    expect(bad).toBeLessThan(1.15);
  });
});
