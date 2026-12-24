import { describe, expect, it } from "vitest";
import {
  chooseNpcAmendmentConcern,
  planNpcCoSponsorship,
  planNpcPresidentialDecision,
  proposeNpcCommitteeAmendment,
  terenaPlatformAxis,
  terenaPlatformCompatibility,
} from "./npcPoliticalStrategy";

const LEFT = {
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
const RIGHT = {
  ISS_LABOR: -1,
  ISS_WELFARE: -1,
  ISS_OWNERSHIP: -1,
  ISS_TRADE: 1,
  ISS_HOUSING: 0,
  ISS_CLIMATE: 0,
  ISS_LIBERTY: -1,
  ISS_IMMIGRATION: -1,
  ISS_POLICING: 1,
};

describe("npcPoliticalStrategy", () => {
  it("projects platform positions onto the native axes and measures compatibility", () => {
    const left = terenaPlatformAxis(LEFT);
    expect(left).not.toBeNull();
    expect(left!.economic).toBeLessThan(0);
    expect(terenaPlatformCompatibility(LEFT, LEFT)).toBe(1);
    expect(terenaPlatformCompatibility(LEFT, RIGHT)).toBe(-1);
    expect(terenaPlatformCompatibility(null, LEFT)).toBe(0);
  });

  it("signs bills without a conflict and vetoes a conflicting bill when the risk is acceptable", () => {
    const billSignal = { axis: { economic: 4, social: 2 } };
    const signed = planNpcPresidentialDecision({
      billTitle: "Public Health Coverage Act",
      platform: LEFT,
      signal: billSignal,
      votesFor: 220,
      votesAgainst: 190,
      totalSeats: 428,
      overrideFraction: 2 / 3,
      approval: 55,
      stubbornness: 60,
    });
    expect(signed.decision).toBe("veto");
    expect(signed.vetoMessage).toContain("Public Health Coverage Act");
    expect(signed.vetoMessage).not.toMatch(/[–—]/);

    const noSignal = planNpcPresidentialDecision({
      billTitle: "Procedural Bill",
      platform: LEFT,
      signal: null,
      votesFor: 214,
      votesAgainst: 214,
      totalSeats: 428,
      overrideFraction: 2 / 3,
      approval: 50,
      stubbornness: 50,
    });
    expect(noSignal.decision).toBe("sign");

    const aligned = planNpcPresidentialDecision({
      billTitle: "Labour Standards Act",
      platform: LEFT,
      signal: { axis: { economic: -4, social: -2 } },
      votesFor: 260,
      votesAgainst: 150,
      totalSeats: 428,
      overrideFraction: 2 / 3,
      approval: 55,
      stubbornness: 60,
    });
    expect(aligned.decision).toBe("sign");
  });

  it("signs a conflicting bill when the Assembly can override and approval is low", () => {
    const plan = planNpcPresidentialDecision({
      billTitle: "Deregulation Act",
      platform: LEFT,
      signal: { axis: { economic: 5, social: 0 } },
      votesFor: 300,
      votesAgainst: 110,
      totalSeats: 428,
      overrideFraction: 2 / 3,
      approval: 30,
      stubbornness: 20,
    });
    expect(plan.decision).toBe("sign");
    expect(plan.overrideRisk).toBe(true);
  });

  it("allows co-sponsorship only for close partner parties with seats and no existing entry", () => {
    const base = {
      sponsorParty: "1",
      partnerParty: "4",
      sponsorPlatform: LEFT,
      partnerPlatform: LEFT,
      partnerSeats: 30,
      existingCoSponsorParties: [],
      sponsorHasMajority: false,
    };
    expect(planNpcCoSponsorship(base).eligible).toBe(true);
    expect(planNpcCoSponsorship({ ...base, existingCoSponsorParties: ["4"] }).eligible).toBe(false);
    expect(planNpcCoSponsorship({ ...base, partnerSeats: 0 }).eligible).toBe(false);
    expect(planNpcCoSponsorship({ ...base, partnerParty: "independent" }).eligible).toBe(false);
    expect(planNpcCoSponsorship({ ...base, partnerParty: "1" }).eligible).toBe(false);
    expect(planNpcCoSponsorship({ ...base, partnerPlatform: RIGHT }).eligible).toBe(false);
  });

  it("produces plain committee amendment text without em or en dashes", () => {
    const concern = chooseNpcAmendmentConcern("Finance and Budget", "Hospital Funding Act");
    expect(concern).toBe("cost");
    const amendment = proposeNpcCommitteeAmendment({
      billTitle: "Hospital Funding Act",
      committeeName: "Finance and Budget",
      partyName: "Labour Party",
      concern,
    });
    expect(amendment.title.length).toBeLessThanOrEqual(120);
    expect(amendment.text).toContain("Finance and Budget");
    expect(amendment.text).toContain("Hospital Funding Act");
    expect(amendment.text).not.toMatch(/[–—]/);
  });
});
