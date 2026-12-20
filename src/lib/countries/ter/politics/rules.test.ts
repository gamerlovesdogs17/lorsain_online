import { describe, expect, it } from "vitest";
import {
  CANON_ISSUE_IDS,
  billSignalFromProvision,
  canonicalFactionPlatform,
  canonicalPartyPlatform,
  mergePlatformUpdate,
  npcRecommendationForce,
  platformAgreement,
  platformAxisVector,
  platformStance,
  terenaPartyRule,
  terenaPartySpectrumOrder,
} from "./rules";

describe("Terena platform rules", () => {
  it("covers all 16 canonical issues for every party and faction", () => {
    expect(CANON_ISSUE_IDS).toHaveLength(16);
    const labour = canonicalPartyPlatform("PARTY_LAB");
    expect(Object.keys(labour).sort()).toEqual([...CANON_ISSUE_IDS].sort());
    expect(labour.ISS_LABOR).toBeCloseTo(0.72);
    const workers = canonicalFactionPlatform("FAC_LAB_LEFT");
    expect(workers.ISS_OWNERSHIP).toBeGreaterThan(labour.ISS_OWNERSHIP);
    expect(workers.ISS_CONCORD).toBeLessThan(labour.ISS_CONCORD);
    expect(canonicalFactionPlatform("FAC_GRN_ECO").ISS_CLIMATE).toBeLessThanOrEqual(1);
  });

  it("projects party platforms onto native economic and social axes", () => {
    const labour = platformAxisVector(canonicalPartyPlatform("PARTY_LAB"));
    const national = platformAxisVector(canonicalPartyPlatform("PARTY_NU"));
    const green = platformAxisVector(canonicalPartyPlatform("PARTY_GRN"));
    const people = platformAxisVector(canonicalPartyPlatform("PARTY_PM"));
    expect(labour.economic).toBeLessThan(-1);
    expect(national.economic).toBeGreaterThan(1);
    expect(labour.social).toBeLessThan(0);
    expect(national.social).toBeGreaterThan(0);
    expect(green.social).toBeLessThan(national.social);
    expect(people.social).toBeGreaterThan(national.social);
  });

  it("validates and merges partial platform updates", () => {
    const base = canonicalPartyPlatform("PARTY_CR");
    const ok = mergePlatformUpdate({ ISS_TRADE: 0.2 }, base);
    expect(ok.ok).toBe(true);
    expect(ok.positions?.ISS_TRADE).toBe(0.2);
    expect(ok.positions?.ISS_LABOR).toBe(base.ISS_LABOR);
    expect(mergePlatformUpdate({ NOPE: 0.2 }, base).ok).toBe(false);
    expect(mergePlatformUpdate({ ISS_TRADE: 2 }, base).ok).toBe(false);
    expect(mergePlatformUpdate({ ISS_TRADE: Number.NaN }, base).ok).toBe(false);
  });

  it("computes bill stances from policy vectors and direct issue signals", () => {
    const labour = canonicalPartyPlatform("PARTY_LAB");
    const national = canonicalPartyPlatform("PARTY_NU");
    const leftBill = { axis: { economic: -4, social: -2 } };
    expect(platformStance(labour, leftBill).stance).toBe("support");
    expect(platformStance(national, leftBill).stance).toBe("oppose");
    const tariff = { issue: { issueId: "ISS_TRADE", direction: 1 } };
    expect(platformStance(national, tariff).stance).toBe("support");
    expect(platformStance(canonicalPartyPlatform("PARTY_CR"), tariff).stance).toBe("support");
    expect(platformStance(labour, tariff).alignment).toBeGreaterThan(0);
  });

  it("derives a bill signal from policy provisions and policy options", () => {
    const options = [
      { id: "opt1", economic: -3, social: -1, effectDirection: 1 },
      { id: "opt2", economic: 3, social: 2, effectDirection: -1 },
    ];
    expect(
      billSignalFromProvision(
        [{ type: "policy", policyOptionId: "opt1", effectDirection: 1 }],
        options
      )
    ).toEqual({ axis: { economic: -3, social: -1 } });
    expect(billSignalFromProvision([{ type: "tariff" }], [])).toEqual({
      issue: { issueId: "ISS_TRADE", direction: 1 },
    });
    expect(billSignalFromProvision([{ type: "create_department" }], [])).toBeNull();
  });

  it("bounds NPC recommendation force below the vote threshold extremes", () => {
    const signal = { axis: { economic: -4, social: -2 } };
    const result = npcRecommendationForce({
      policies: { economic: -3, social: -1 },
      partyPlatform: canonicalPartyPlatform("PARTY_LAB"),
      factionPlatform: canonicalFactionPlatform("FAC_LAB_LEFT"),
      signal,
      loyalty: 95,
      stubbornness: 5,
    });
    expect(result.partyStance.stance).toBe("support");
    expect(result.force).toBeGreaterThan(0);
    expect(result.force).toBeLessThanOrEqual(18);
    const stubborn = npcRecommendationForce({
      policies: { economic: 4, social: 3 },
      partyPlatform: canonicalPartyPlatform("PARTY_LAB"),
      factionPlatform: canonicalFactionPlatform("FAC_LAB_LEFT"),
      signal,
      loyalty: 5,
      stubbornness: 95,
    });
    expect(stubborn.force).toBeLessThan(result.force);
    expect(stubborn.force).toBeGreaterThanOrEqual(-18);
    const neutral = npcRecommendationForce({
      policies: { economic: 0, social: 0 },
      partyPlatform: canonicalPartyPlatform("PARTY_NU"),
      signal: null,
      loyalty: 50,
      stubbornness: 50,
    });
    expect(neutral.force).toBe(0);
  });

  it("keeps faction platforms distinct and related to their party", () => {
    const labour = canonicalPartyPlatform("PARTY_LAB");
    expect(platformAgreement(labour, canonicalFactionPlatform("FAC_LAB_SD"))).toBe(100);
    expect(platformAgreement(labour, canonicalFactionPlatform("FAC_LAB_LEFT"))).toBeLessThan(100);
    expect(
      platformAgreement(
        canonicalFactionPlatform("FAC_NU_MARKET"),
        canonicalFactionPlatform("FAC_NU_NAT")
      )
    ).toBeLessThan(100);
  });

  it("restores distinct party rules for leadership and nominations", () => {
    const labour = terenaPartyRule("PARTY_LAB");
    const national = terenaPartyRule("PARTY_NU");
    const civic = terenaPartyRule("PARTY_CR");
    const green = terenaPartyRule("PARTY_GRN");
    const regional = terenaPartyRule("PARTY_RL");
    const people = terenaPartyRule("PARTY_PM");
    expect(labour?.affiliateWeight).toBeCloseTo(0.2);
    expect(national?.caucusEndorsementThreshold).toBeCloseTo(0.15);
    expect(civic?.supporterParticipation).toBe(true);
    expect(green?.conventionDelegates).toBe(true);
    expect(regional?.provincialDelegateWeighting).toBe(true);
    expect(people?.directMemberBallot).toBe(true);
    expect(labour?.leadershipRule).not.toBe(labour?.nominationRule);
    expect(
      new Set([
        labour?.ruleId,
        national?.ruleId,
        civic?.ruleId,
        green?.ruleId,
        regional?.ruleId,
        people?.ruleId,
      ]).size
    ).toBe(6);
  });

  it("orders parties left to right on the Assembly spectrum", () => {
    const order = ["PARTY_LAB", "PARTY_GRN", "PARTY_CR", "PARTY_RL", "PARTY_NU", "PARTY_PM"].map(
      (id) => terenaPartySpectrumOrder(id)
    );
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(terenaPartySpectrumOrder(null, "Independent")).toBeGreaterThan(
      terenaPartySpectrumOrder("PARTY_RL")
    );
    expect(terenaPartySpectrumOrder(null, "Independent")).toBeLessThan(
      terenaPartySpectrumOrder("PARTY_NU")
    );
  });

  it("reads option vectors using each provision's own legislation type", () => {
    const billOptions = [{ id: "opt-bill", economic: 1, social: 1, effectDirection: 1 }];
    const provisionOptions = [{ id: "opt-own", economic: -4, social: 2, effectDirection: 1 }];
    expect(
      billSignalFromProvision(
        [
          {
            type: "policy",
            legislationTypeId: "LT_OWN",
            policyOptionId: "opt-own",
            effectDirection: 1,
          },
        ],
        billOptions,
        { LT_OWN: provisionOptions }
      )
    ).toEqual({ axis: { economic: -4, social: 2 } });
  });
});
