import { describe, expect, it } from "vitest";
import {
  NPC_CAMPAIGN_STRENGTH_TARGET,
  planNpcCampaignAction,
  type NpcCampaignDecisionInput,
  type NpcCampaignTree,
} from "./npcCampaignRules";

const EMPTY_TREE: NpcCampaignTree = { starter: false, a: 0, b: 0, c: 0 };
const MAXED_TREE: NpcCampaignTree = { starter: true, a: 3, b: 3, c: 3 };

function input(overrides: Partial<NpcCampaignDecisionInput> = {}): NpcCampaignDecisionInput {
  return {
    fundsAnchor: 300_000,
    actions: 40,
    campaignStrength: 0,
    trees: {
      fundraising: EMPTY_TREE,
      groundGame: EMPTY_TREE,
      mediaSpending: EMPTY_TREE,
      oppositionResearch: EMPTY_TREE,
    },
    electionActive: true,
    generalPhase: false,
    turnsToElection: 20,
    currentTurn: 100,
    lastActivityTurn: null,
    support: 50,
    rivalSupport: 48,
    incumbent: false,
    favorability: 55,
    politicalInfluence: 40,
    endorsementCount: 1,
    personality: { loyalty: 50, ambition: 60, stubbornness: 40 },
    policyPriorities: ["ISS_LABOR"],
    ...overrides,
  };
}

describe("NPC campaign rules", () => {
  it("idles without an active election or inside the action cooldown", () => {
    expect(planNpcCampaignAction(input({ electionActive: false })).action).toBe("idle");
    expect(planNpcCampaignAction(input({ lastActivityTurn: 98 })).action).toBe("idle");
    expect(planNpcCampaignAction(input({ lastActivityTurn: 95 })).action).not.toBe("idle");
  });

  it("buys an affordable upgrade and prices it in anchor funds", () => {
    const plan = planNpcCampaignAction(input());
    expect(plan.action).toBe("upgrade");
    expect(plan.lever).toBeTruthy();
    expect(plan.branch).toBeNull();
    expect(plan.nextLevel).toBe(1);
    expect(plan.fundsCostAnchor).toBeGreaterThan(0);
    expect(plan.actionsCost).toBeGreaterThan(0);
    expect(planNpcCampaignAction(input())).toEqual(plan);
  });

  it("upgrades a branch only after its starter is unlocked", () => {
    const plan = planNpcCampaignAction(
      input({
        fundsAnchor: 2_000_000,
        actions: 200,
        favorability: 30,
        support: 40,
        rivalSupport: 55,
        trees: {
          fundraising: MAXED_TREE,
          groundGame: MAXED_TREE,
          mediaSpending: { starter: true, a: 0, b: 0, c: 0 },
          oppositionResearch: MAXED_TREE,
        },
      })
    );
    expect(plan.action).toBe("upgrade");
    expect(plan.lever).toBe("mediaSpending");
    expect(plan.branch).toBe("a");
    expect(plan.nextLevel).toBe(1);
  });

  it("falls back to polling and preparation when upgrades are maxed or unaffordable", () => {
    const plan = planNpcCampaignAction(
      input({
        fundsAnchor: 100_000,
        actions: 20,
        campaignStrength: 0,
        trees: {
          fundraising: MAXED_TREE,
          groundGame: MAXED_TREE,
          mediaSpending: MAXED_TREE,
          oppositionResearch: MAXED_TREE,
        },
      })
    );
    expect(plan.action).toBe("outreach");
    expect(plan.strengthPoints).toBeGreaterThan(0);
    expect(plan.fundsCostAnchor).toBeGreaterThan(0);
    expect(plan.actionsCost).toBeGreaterThan(0);
  });

  it("saves instead of overspending the reserve and stops at the strength target", () => {
    const plan = planNpcCampaignAction(
      input({
        fundsAnchor: 40_000,
        actions: 12,
        campaignStrength: NPC_CAMPAIGN_STRENGTH_TARGET,
        favorability: 30,
        support: 40,
        rivalSupport: 55,
      })
    );
    expect(plan.action).toBe("idle");
    expect(plan.reason).toContain("Saving");
    expect(plan.fundsCostAnchor).toBe(0);
  });

  it("withdraws only a hopeless non-incumbent with no endorsements", () => {
    const hopeless = input({
      fundsAnchor: 5_000,
      actions: 1,
      support: 12,
      rivalSupport: 55,
      incumbent: false,
      endorsementCount: 0,
      turnsToElection: 8,
      personality: { loyalty: 50, ambition: 55, stubbornness: 30 },
    });
    expect(planNpcCampaignAction(hopeless).action).toBe("withdraw");
    expect(planNpcCampaignAction({ ...hopeless, incumbent: true }).action).not.toBe("withdraw");
    expect(planNpcCampaignAction({ ...hopeless, endorsementCount: 1 }).action).not.toBe("withdraw");
    expect(planNpcCampaignAction({ ...hopeless, turnsToElection: 20 }).action).not.toBe("withdraw");
  });
});
