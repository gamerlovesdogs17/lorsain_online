import { describe, expect, it } from "vitest";
import { planNpcWhipRecommendation } from "./npcLegislativeRules";

const LEFT_PLATFORM = {
  ISS_LABOR: 1,
  ISS_WELFARE: 1,
  ISS_OWNERSHIP: 1,
  ISS_TRADE: -1,
  ISS_HOUSING: 0,
  ISS_CLIMATE: 0,
  ISS_LIBERTY: 1,
  ISS_IMMIGRATION: 1,
  ISS_POLICING: -1,
};

describe("NPC legislative whip rules", () => {
  it("recommends support or oppose from a clear platform alignment", () => {
    const support = planNpcWhipRecommendation({
      platform: LEFT_PLATFORM,
      signal: { axis: { economic: -1, social: -0.5 } },
      institutionalLoyalty: 70,
      stubbornness: 30,
    });
    expect(support.recommendation).toBe("support");
    expect(support.changed).toBe(true);
    expect(support.alignment).toBeGreaterThan(0);

    const oppose = planNpcWhipRecommendation({
      platform: LEFT_PLATFORM,
      signal: { axis: { economic: 1, social: 0.5 } },
      institutionalLoyalty: 70,
      stubbornness: 30,
    });
    expect(oppose.recommendation).toBe("oppose");
    expect(oppose.alignment).toBeLessThan(0);
  });

  it("abstains without a clear policy signal and reports unchanged repeats", () => {
    const noSignal = planNpcWhipRecommendation({
      platform: LEFT_PLATFORM,
      signal: null,
      institutionalLoyalty: 70,
      stubbornness: 30,
      existing: "abstain",
    });
    expect(noSignal.recommendation).toBe("abstain");
    expect(noSignal.changed).toBe(false);
    const repeat = planNpcWhipRecommendation({
      platform: LEFT_PLATFORM,
      signal: { axis: { economic: -1, social: -0.5 } },
      institutionalLoyalty: 70,
      stubbornness: 30,
      existing: "support",
    });
    expect(repeat.changed).toBe(false);
    expect(
      planNpcWhipRecommendation({
        platform: LEFT_PLATFORM,
        signal: { axis: { economic: -1, social: -0.5 } },
        institutionalLoyalty: 70,
        stubbornness: 30,
        existing: "oppose",
      }).changed
    ).toBe(true);
  });

  it("raises the abstention threshold for low-loyalty stubborn whips", () => {
    const moderate = planNpcWhipRecommendation({
      platform: { ISS_TRADE: 0.2 },
      signal: { issue: { issueId: "ISS_TRADE", direction: 1 } },
      institutionalLoyalty: 80,
      stubbornness: 20,
    });
    expect(moderate.recommendation).toBe("support");
    const stubborn = planNpcWhipRecommendation({
      platform: { ISS_TRADE: 0.2 },
      signal: { issue: { issueId: "ISS_TRADE", direction: 1 } },
      institutionalLoyalty: 20,
      stubbornness: 90,
    });
    expect(stubborn.recommendation).toBe("abstain");
  });

  it("coordinates a coalition partner to support its bargained bill", () => {
    const coalition = planNpcWhipRecommendation({
      platform: LEFT_PLATFORM,
      signal: { axis: { economic: 1, social: 0.5 } },
      institutionalLoyalty: 70,
      stubbornness: 30,
      partyId: "1",
      coalitionPartners: ["2", "1"],
    });
    expect(coalition.recommendation).toBe("support");
    expect(coalition.reason).toBe("Coalition partner on the bill");
    expect(coalition.changed).toBe(true);
    const withoutAgreement = planNpcWhipRecommendation({
      platform: LEFT_PLATFORM,
      signal: { axis: { economic: 1, social: 0.5 } },
      institutionalLoyalty: 70,
      stubbornness: 30,
      partyId: "3",
      coalitionPartners: ["2", "1"],
    });
    expect(withoutAgreement.recommendation).toBe("oppose");
  });
});
