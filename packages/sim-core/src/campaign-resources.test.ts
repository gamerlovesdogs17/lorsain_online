import { describe, expect, it } from "vitest";
import {
  ADVERTISE_FUND_COST,
  applyCampaignResourceYield,
  campaignResourceIntensityBonus,
  DEFAULT_CAMPAIGN_RESOURCES,
} from "./campaign-resources";

describe("campaign-resources", () => {
  it("fundraising builds a usable war chest", () => {
    const once = applyCampaignResourceYield(DEFAULT_CAMPAIGN_RESOURCES, "fundraise");
    expect(once.funds).toBeGreaterThan(1);
    const twice = applyCampaignResourceYield(once, "fundraise");
    expect(twice.funds).toBeGreaterThan(once.funds);
  });

  it("advertise spends funds for a stronger push", () => {
    const funded = { funds: ADVERTISE_FUND_COST + 1, volunteers: 0 };
    const rich = campaignResourceIntensityBonus("advertise", funded);
    expect(rich.spentFunds).toBe(ADVERTISE_FUND_COST);
    expect(rich.intensityMul).toBeGreaterThan(1.2);
    expect(rich.next.funds).toBe(1);

    const broke = campaignResourceIntensityBonus("advertise", DEFAULT_CAMPAIGN_RESOURCES);
    expect(broke.spentFunds).toBe(0);
    expect(broke.intensityMul).toBeLessThan(1);
  });

  it("volunteers amplify canvassing", () => {
    const boosted = campaignResourceIntensityBonus("canvass", {
      funds: 0,
      volunteers: 6,
    });
    expect(boosted.intensityMul).toBeGreaterThan(1);
    expect(boosted.next.volunteers).toBe(6);
  });
});
