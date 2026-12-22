import { describe, expect, it } from "vitest";
import { emptyConstitutionalOrder } from "@/lib/countries/ter/rules/constitutionalOrder";
import {
  terenaCivilSocietyRule,
  terenaPressRule,
} from "@/lib/countries/ter/rules/civilSocietyConstitution";
import {
  computeOpinionSnapshot,
  evaluateOrgBillStance,
  inferBillDirection,
  mediaInfluenceWeight,
  organizationCapacityTarget,
  organizationInfluenceScore,
  organizationConstituentWeight,
  restrictionReliefActive,
  type OpinionMacroInput,
} from "./rules";
import type { CivilSocietyOrganization } from "@/lib/db/types/civilSociety";
import type { ObjectId } from "mongodb";

function orderWith(civilLiberties: string, pressFreedom: string) {
  return {
    ...emptyConstitutionalOrder(),
    civilLiberties: civilLiberties as ReturnType<typeof emptyConstitutionalOrder>["civilLiberties"],
    pressFreedom: pressFreedom as ReturnType<typeof emptyConstitutionalOrder>["pressFreedom"],
  };
}

function org(overrides: Partial<CivilSocietyOrganization> = {}): CivilSocietyOrganization {
  const now = new Date("2028-01-01T00:00:00Z");
  return {
    _id: "org-1" as unknown as ObjectId,
    canonicalId: "TEST_ORG",
    slug: "test-org",
    countryId: "TER",
    name: "Test Organization",
    shortName: "Test Org",
    category: "civil_liberties",
    description: "A test organization.",
    constituencyLabel: "Test citizens",
    regionIds: ["P01"],
    issueIds: ["ISS_LIBERTY"],
    leanPartyIds: ["PARTY_LAB"],
    priorities: [{ issueId: "ISS_LIBERTY", salience: 70, direction: 0.4 }],
    status: "active",
    leadership: { kind: "npc", name: "Leader", title: "Chair" },
    treasury: 10_000,
    capacity: 40,
    baseConstituents: 500,
    explicitMemberCount: 10,
    linkedUnionSectorTypes: [],
    linkedNativeUnionIds: [],
    linkedSectorTypes: [],
    createdTurn: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("Article II civil society and press rules", () => {
  it("defaults to the standard charter, a free press and judicial review", () => {
    const civil = terenaCivilSocietyRule(emptyConstitutionalOrder());
    const press = terenaPressRule(emptyConstitutionalOrder());
    expect(civil.mode).toBe("standard_charter");
    expect(civil.permitRequiredForProtest).toBe(false);
    expect(civil.restrictionReviewable).toBe(true);
    expect(civil.suspensionAuthority).toBe("court_ordered");
    expect(press.mode).toBe("free_press");
    expect(press.licenseRequiredForEditorials).toBe(false);
    expect(press.editorialCapPerTurn).toBe(2);
  });

  it("changes real organizing, permit, review, licensing and reach rules across alternatives", () => {
    const absolute = orderWith("broad_democratic_liberties", "state_media_priority");
    const security = orderWith("security_qualified_liberties", "free_press");
    const restricted = orderWith("restricted_political_expression", "licensed_press");
    const statePriority = orderWith("broad_democratic_liberties", "state_media_priority");

    expect(terenaCivilSocietyRule(absolute).organizingCapacityBonus).toBeGreaterThan(
      terenaCivilSocietyRule(security).organizingCapacityBonus
    );
    expect(terenaCivilSocietyRule(security).permitRequiredForProtest).toBe(true);
    expect(terenaCivilSocietyRule(security).restrictionReviewable).toBe(true);
    expect(terenaCivilSocietyRule(restricted).restrictionReviewable).toBe(false);
    expect(terenaCivilSocietyRule(restricted).suspensionAuthority).toBe("government_order");
    expect(terenaPressRule(restricted).licenseRequiredForEditorials).toBe(true);
    expect(terenaPressRule(restricted).editorialCapPerTurn).toBeLessThan(
      terenaPressRule(orderWith("broad_democratic_liberties", "free_press")).editorialCapPerTurn
    );
    expect(terenaPressRule(statePriority).publicBroadcasterReachMultiplier).toBeGreaterThan(
      terenaPressRule(orderWith("broad_democratic_liberties", "free_press"))
        .publicBroadcasterReachMultiplier
    );
  });
});

describe("organization capacity, stance and media influence", () => {
  it("keeps capacity and influence bounded and responds to civil liberties rules", () => {
    const free = terenaCivilSocietyRule(emptyConstitutionalOrder());
    const restricted = terenaCivilSocietyRule(
      orderWith("restricted_political_expression", "licensed_press")
    );
    const targetFree = organizationCapacityTarget(org(), free, 10);
    const targetRestricted = organizationCapacityTarget(org(), restricted, 10);
    expect(targetFree).toBeGreaterThan(targetRestricted);
    expect(targetFree).toBeLessThanOrEqual(100);
    expect(targetRestricted).toBeGreaterThanOrEqual(0);
  });

  it("evaluates bill positions from the organization's own priority direction", () => {
    const supporting = org({
      priorities: [{ issueId: "ISS_LIBERTY", salience: 80, direction: 1 }],
    });
    const opposing = org({ priorities: [{ issueId: "ISS_LIBERTY", salience: 80, direction: -1 }] });
    const bill = {
      title: "Civil Liberties Protection Act",
      summary: "Protects assembly and press freedom",
      issueIds: ["ISS_LIBERTY"],
      categories: ["civil_liberties"],
      legislationTypeId: "civil_liberties",
      policyDomain: "liberties",
      policyOptionIndex: 0,
    };
    expect(inferBillDirection(bill)).toBeGreaterThanOrEqual(-1);
    const first = evaluateOrgBillStance(supporting, bill);
    const second = evaluateOrgBillStance(opposing, bill);
    expect(first.issueIds).toContain("ISS_LIBERTY");
    expect(first.score).toBeGreaterThan(second.score);
    expect(["support", "oppose", "neutral"]).toContain(first.stance);
  });

  it("caps media influence regardless of outlet money or repeated publishing", () => {
    const free = terenaPressRule(emptyConstitutionalOrder());
    const licensed = terenaPressRule(orderWith("broad_democratic_liberties", "licensed_press"));
    const profile = {
      ownership: "Trust",
      editorialStance: 0.2,
      audienceSize: 100_000,
      reachRegionIds: ["P01"],
      credibility: 70,
      reportingPriorities: ["ISS_LIBERTY"],
      reportsPerTurn: 3,
      editorialsPerTurn: 2,
      licenseStatus: "licensed" as const,
      editorialCapacity: 50,
    };
    const weightFree = mediaInfluenceWeight(profile, free, 0);
    const weightLicensed = mediaInfluenceWeight(profile, licensed, 0);
    expect(weightFree).toBeGreaterThan(0);
    expect(weightFree).toBeLessThanOrEqual(1.6);
    expect(weightLicensed).toBeLessThanOrEqual(weightFree);
    expect(organizationInfluenceScore(org({ treasury: 1_000_000_000 }), free, 0)).toBe(
      organizationInfluenceScore(org({ treasury: 10 }), free, 0)
    );
    expect(organizationConstituentWeight(org())).toBeGreaterThan(0);
  });
});

describe("restriction relief after judicial review", () => {
  it("blocks reimposition through the same ground while court relief holds", () => {
    const lifted = {
      reason: "Restricted by government order.",
      imposedTurn: 80,
      status: "lifted" as const,
      caseId: "case-1",
      liftedTurn: 84,
      liftedByCaseId: "case-1",
    };
    expect(restrictionReliefActive(null, 84)).toBe(false);
    expect(restrictionReliefActive({ ...lifted, status: "active" }, 84)).toBe(false);
    expect(restrictionReliefActive(lifted, 84)).toBe(true);
    expect(restrictionReliefActive(lifted, 95)).toBe(true);
    expect(restrictionReliefActive(lifted, 96)).toBe(false);
  });
});

describe("public opinion snapshot", () => {
  const regions: OpinionMacroInput[] = [
    {
      regionId: "P01",
      gdpGrowth: -2.8,
      unemploymentRate: 15,
      medianIncome: 22_000,
      costOfLivingTrend: 2.2,
      povertyRate: 29,
      population: 800_000,
    },
    {
      regionId: "P02",
      gdpGrowth: -3.4,
      unemploymentRate: 16,
      medianIncome: 20_000,
      costOfLivingTrend: 2.5,
      povertyRate: 33,
      population: 500_000,
    },
  ];

  it("produces distinct bounded national, regional and group sentiment", () => {
    const snapshot = computeOpinionSnapshot({
      countryId: "TER",
      turn: 2,
      now: new Date("2028-01-10T00:00:00Z"),
      nationalApproval: 44,
      previous: null,
      regions,
      bills: [],
      events: [],
      advocacyCount: 0,
      orgSignals: { support: 0, oppose: 0, totalInfluence: 0 },
      media: {
        reports: 2,
        editorials: 1,
        outlets: 2,
        stancePressure: 0.1,
        publicBroadcasterShare: 0.2,
      },
      regionalActivity: {},
      pressRule: terenaPressRule(emptyConstitutionalOrder()),
      civilRule: terenaCivilSocietyRule(emptyConstitutionalOrder()),
      institutionalInputs: { courts: 55, assembly: 50, unions: 48 },
    });
    expect(snapshot.national.governmentApproval).toBeGreaterThanOrEqual(0);
    expect(snapshot.national.governmentApproval).toBeLessThanOrEqual(100);
    expect(snapshot.regions.P01!.governmentApproval).not.toBe(
      snapshot.regions.P02!.governmentApproval
    );
    expect(snapshot.regions.P02!.governmentApproval).toBeLessThan(
      snapshot.regions.P01!.governmentApproval
    );
    expect(snapshot.groups.industrial_workers!.governmentApproval).not.toBe(
      snapshot.groups.industry_employers!.governmentApproval
    );
    expect(snapshot.uncertainty).toBeGreaterThan(0);
    expect(snapshot.drivers.length).toBeGreaterThan(0);
    expect(Object.keys(snapshot.regions).sort()).toEqual(["P01", "P02"]);
  });

  it("limits per-turn movement and decays toward a stable range across turns", () => {
    const baseInput = {
      countryId: "TER" as const,
      now: new Date("2028-01-10T00:00:00Z"),
      regions,
      bills: [],
      events: [],
      advocacyCount: 0,
      orgSignals: { support: 0, oppose: 0, totalInfluence: 0 },
      media: {
        reports: 0,
        editorials: 0,
        outlets: 0,
        stancePressure: 0,
        publicBroadcasterShare: 0,
      },
      regionalActivity: {},
      pressRule: terenaPressRule(emptyConstitutionalOrder()),
      civilRule: terenaCivilSocietyRule(emptyConstitutionalOrder()),
      institutionalInputs: { courts: 55, assembly: 50, unions: 48 },
    };
    const first = computeOpinionSnapshot({
      ...baseInput,
      turn: 1,
      nationalApproval: 20,
      previous: null,
    });
    const second = computeOpinionSnapshot({
      ...baseInput,
      turn: 2,
      nationalApproval: 90,
      previous: first,
    });
    expect(
      Math.abs(second.national.governmentApproval - first.national.governmentApproval)
    ).toBeLessThanOrEqual(1.5);
    expect(second.prevDelta.governmentApproval).toBeCloseTo(
      second.national.governmentApproval - first.national.governmentApproval,
      1
    );
  });
});
