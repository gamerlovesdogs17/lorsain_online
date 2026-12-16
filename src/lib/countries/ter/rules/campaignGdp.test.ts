import { describe, expect, it } from "vitest";
import {
  resolveCampaignGdpBaseline,
  hasGdpBaseline,
  eraGdpPerCapitaIndex,
  nationalGdpPerCapitaIndex,
} from "@/lib/campaigns/rules/gdpBaseline";
import { terenaOpeningRegions } from "../openingRegions";
import { getFundMultiplier } from "@/lib/actions/rules";
import { getIncomeGdpScalar } from "@/lib/utils/fundGeneration";

describe("Terena native campaign money denomination", () => {
  it("reconciles the campaign denominator with native regional GDP and population", () => {
    const live = nationalGdpPerCapitaIndex(terenaOpeningRegions());
    const result = resolveCampaignGdpBaseline("TER", "2028-default");
    expect(result).toEqual({
      baseline: 45_000,
      era: "2028",
      bundlePreset: "2028-default",
      unit: "local",
    });
    expect(live.get("TER")).toBeCloseTo(result.baseline, 8);
    expect(eraGdpPerCapitaIndex(["TER"], "2028-default").get("TER")).toBe(45_000);
    expect(hasGdpBaseline("TER", "2028-default")).toBe(true);
    expect(getFundMultiplier(0, 3_240_000, 72_000_000, "TER", "2028-default")).toBe(1);
    expect(getIncomeGdpScalar(3_240_000, 72_000_000, "TER", "2028-default")).toBe(1);
  });
  it("does not activate Terena monetary pricing in the fallback or unknown worlds", () => {
    for (const preset of ["2027-default", "2019-default", "2031-default"]) {
      expect(hasGdpBaseline("TER", preset)).toBe(false);
      expect(() => resolveCampaignGdpBaseline("TER", preset)).toThrow(/no GDP baseline/);
    }
    expect(hasGdpBaseline("TER")).toBe(true);
    expect(() => resolveCampaignGdpBaseline("TER")).toThrow(/no GDP baseline/);
    expect(eraGdpPerCapitaIndex(["TER"]).has("TER")).toBe(false);
    expect(hasGdpBaseline("US", "2027-default")).toBe(true);
    expect(() => resolveCampaignGdpBaseline("constructor", "2028-default")).toThrow(
      /no GDP baseline/
    );
  });
});
