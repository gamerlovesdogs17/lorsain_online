import { describe, expect, it } from "vitest";
import {
  planNpcPartyInvestment,
  planNpcPartyPlatform,
  selectNpcCaucusChair,
  selectNpcPartyChair,
} from "./npcPartyRules";

describe("NPC party rules", () => {
  it("moves a left leader's platform toward labour and welfare priorities", () => {
    const plan = planNpcPartyPlatform({
      positions: {},
      economicLean: -3,
      socialLean: -2,
      policyPriorities: ["ISS_LABOR", "ISS_WELFARE"],
      ambition: 60,
    });
    expect(plan.changed).toBe(true);
    expect(plan.positions.ISS_LABOR).toBeGreaterThan(0);
    expect(plan.positions.ISS_WELFARE).toBeGreaterThan(0);
    expect(plan.positions.ISS_LIBERTY).toBeGreaterThan(0);
    expect(plan.positions.ISS_IMMIGRATION).toBeGreaterThan(0);
    expect(Object.keys(plan.positions)).toHaveLength(4);
  });

  it("handles a right leader and stops when the platform is aligned", () => {
    const first = planNpcPartyPlatform({
      positions: {},
      economicLean: 4,
      socialLean: 3,
      policyPriorities: ["ISS_TRADE"],
      ambition: 65,
    });
    expect(first.changed).toBe(true);
    expect(first.positions.ISS_TRADE).toBeGreaterThan(0);
    expect(first.positions.ISS_LABOR).toBeLessThan(0);
    const aligned = planNpcPartyPlatform({
      positions: {
        ISS_LABOR: -1,
        ISS_WELFARE: -1,
        ISS_OWNERSHIP: -1,
        ISS_TRADE: 1,
        ISS_LIBERTY: -1,
        ISS_IMMIGRATION: -1,
        ISS_POLICING: 1,
      },
      economicLean: 4,
      socialLean: 3,
      policyPriorities: ["ISS_TRADE"],
      ambition: 65,
    });
    expect(aligned.changed).toBe(false);
  });

  it("sets a bounded lawful investment budget and pauses at the reserve cap", () => {
    const raised = planNpcPartyInvestment({
      treasury: 500_000,
      politicalStrength: 10,
      politicalStrengthCap: 100,
      currentBudget: 0,
      leaderAmbition: 80,
      electionSoon: true,
    });
    expect(raised.changed).toBe(true);
    expect(raised.budget).toBeGreaterThan(0);
    expect(raised.budget).toBeLessThanOrEqual(20_000);
    expect(raised.budget % 1_000).toBe(0);
    expect(
      planNpcPartyInvestment({
        treasury: 500_000,
        politicalStrength: 95,
        politicalStrengthCap: 100,
        currentBudget: 10_000,
        leaderAmbition: 80,
        electionSoon: false,
      })
    ).toMatchObject({ changed: true, budget: 0 });
    expect(
      planNpcPartyInvestment({
        treasury: 5_000,
        politicalStrength: 10,
        politicalStrengthCap: 100,
        currentBudget: 0,
        leaderAmbition: 80,
        electionSoon: false,
      }).changed
    ).toBe(false);
  });

  it("prefers seated legislators for party and faction chair vacancies", () => {
    const chosen = selectNpcPartyChair([
      { id: "b", isAssemblyMember: false, politicalInfluence: 95, favorability: 90 },
      { id: "a", isAssemblyMember: true, politicalInfluence: 10, favorability: 55 },
    ]);
    expect(chosen?.id).toBe("a");
    const faction = selectNpcCaucusChair([
      { id: "c", isCaucusMember: false, isAssemblyMember: true, politicalInfluence: 30 },
      { id: "d", isCaucusMember: true, isAssemblyMember: false, politicalInfluence: 30 },
    ]);
    expect(faction?.id).toBe("c");
    expect(selectNpcPartyChair([])).toBeNull();
  });
});
