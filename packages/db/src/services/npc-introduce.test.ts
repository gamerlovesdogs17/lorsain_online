import { describe, expect, it } from "vitest";
import { chooseNpcIntroduce } from "./npc-introduce";

describe("chooseNpcIntroduce", () => {
  it("skips when active bill cap is reached", () => {
    const pick = chooseNpcIntroduce({
      politicianId: "pol-1",
      ideology: { economic: 0.8, social: 0.2, authority: -0.1 },
      ambition: 0.9,
      legislationSkill: 0.9,
      issueSalience: {},
      partyPlatformIssueIds: [],
      governingAgendaIssueIds: [],
      currentProvisionOptions: {},
      openProvisionIds: new Set(),
      openTitleKeys: new Set(),
      activeBillCount: 10,
      maxActiveBills: 10,
      seed: "test",
    });
    expect(pick).toBeNull();
  });

  it("prefers non-founding options aligned with ideology when propensity passes", () => {
    let hit = 0;
    for (let i = 0; i < 40; i++) {
      const pick = chooseNpcIntroduce({
        politicianId: `pol-${i}`,
        ideology: { economic: 0.9, social: 0.1, authority: 0, globalism: 0, environment: 0.2 },
        ambition: 1,
        legislationSkill: 1,
        issueSalience: { ISS_LABOR: 1 },
        partyPlatformIssueIds: ["ISS_LABOR"],
        governingAgendaIssueIds: ["ISS_LABOR"],
        currentProvisionOptions: {},
        openProvisionIds: new Set(),
        openTitleKeys: new Set(),
        activeBillCount: 0,
        maxActiveBills: 10,
        seed: `seed-${i}`,
      });
      if (pick) {
        hit += 1;
        expect(pick.provisionId).toBeTruthy();
        expect(pick.optionId).toBeTruthy();
        expect(pick.billTitle).toBeTruthy();
      }
    }
    expect(hit).toBeGreaterThan(0);
  });

  it("forceProposal bypasses propensity refusal", () => {
    const pick = chooseNpcIntroduce({
      politicianId: "pol-force",
      ideology: { economic: 0, social: 0, authority: 0 },
      ambition: 0,
      legislationSkill: 0,
      issueSalience: {},
      partyPlatformIssueIds: [],
      governingAgendaIssueIds: [],
      currentProvisionOptions: {},
      openProvisionIds: new Set(),
      openTitleKeys: new Set(),
      activeBillCount: 0,
      maxActiveBills: 10,
      seed: "force-seed",
      forceProposal: true,
    });
    expect(pick).not.toBeNull();
    expect(pick?.provisionId).toBeTruthy();
  });

  it("without forceProposal, low propensity may refuse", () => {
    let nulls = 0;
    for (let i = 0; i < 30; i++) {
      const pick = chooseNpcIntroduce({
        politicianId: `pol-low-${i}`,
        ideology: { economic: 0, social: 0, authority: 0 },
        ambition: 0,
        legislationSkill: 0,
        issueSalience: {},
        partyPlatformIssueIds: [],
        governingAgendaIssueIds: [],
        currentProvisionOptions: {},
        openProvisionIds: new Set(),
        openTitleKeys: new Set(),
        activeBillCount: 0,
        maxActiveBills: 10,
        seed: `low-${i}`,
        forceProposal: false,
      });
      if (!pick) nulls += 1;
    }
    expect(nulls).toBeGreaterThan(0);
  });
});
