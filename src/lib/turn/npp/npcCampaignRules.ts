import {
  getEffectiveBranchCost,
  type OpsBranchKey,
  type UpgradeCategory,
} from "@/lib/campaigns/upgradeCosts";
import {
  campaignStrengthContributionActions,
  campaignStrengthContributionCost,
} from "@/lib/campaigns/campaignStrength";

export type NpcCampaignLever = UpgradeCategory;
export type NpcCampaignAction = "upgrade" | "outreach" | "withdraw" | "idle";

export interface NpcCampaignTree {
  starter: boolean;
  a: number;
  b: number;
  c: number;
}

export interface NpcCampaignDecisionInput {
  fundsAnchor: number;
  actions: number;
  campaignStrength: number;
  trees: Partial<Record<NpcCampaignLever, NpcCampaignTree>>;
  electionActive: boolean;
  generalPhase: boolean;
  turnsToElection: number | null;
  currentTurn: number;
  lastActivityTurn: number | null;
  support: number;
  rivalSupport: number | null;
  incumbent: boolean;
  favorability: number;
  politicalInfluence: number;
  endorsementCount: number;
  personality: { loyalty: number; ambition: number; stubbornness: number };
  policyPriorities?: readonly string[];
}

export interface NpcCampaignPlan {
  action: NpcCampaignAction;
  lever?: NpcCampaignLever;
  branch?: OpsBranchKey | null;
  nextLevel?: number;
  fundsCostAnchor: number;
  actionsCost: number;
  lumpSumAnchor?: number;
  strengthPoints?: number;
  reason: string;
}

export const NPC_CAMPAIGN_ACTION_COOLDOWN_TURNS = 4;
export const NPC_CAMPAIGN_FUNDS_RESERVE_ANCHOR = 20_000;
export const NPC_CAMPAIGN_STRENGTH_TARGET = 600;
export const NPC_CAMPAIGN_PREP_POINTS = 150;

const EMPTY_TREE: NpcCampaignTree = { starter: false, a: 0, b: 0, c: 0 };
const LEVER_ORDER: readonly NpcCampaignLever[] = [
  "fundraising",
  "groundGame",
  "mediaSpending",
  "oppositionResearch",
];
const TREE_FIELD: Record<NpcCampaignLever, keyof NpcCampaignDecisionInput["trees"]> = {
  fundraising: "fundraising",
  groundGame: "groundGame",
  mediaSpending: "mediaSpending",
  oppositionResearch: "oppositionResearch",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

function treeFor(input: NpcCampaignDecisionInput, lever: NpcCampaignLever): NpcCampaignTree {
  const tree = input.trees[TREE_FIELD[lever]];
  if (!tree) return EMPTY_TREE;
  return {
    starter: tree.starter === true,
    a: Math.max(0, Math.floor(finite(tree.a))),
    b: Math.max(0, Math.floor(finite(tree.b))),
    c: Math.max(0, Math.floor(finite(tree.c))),
  };
}

interface UpgradeOption {
  lever: NpcCampaignLever;
  branch: OpsBranchKey | null;
  currentLevel: number;
  nextLevel: number;
  fundsAnchor: number;
  actions: number;
  lumpSumAnchor: number;
  effect: string;
}

function preferredBranches(
  input: NpcCampaignDecisionInput,
  lever: NpcCampaignLever,
  rivalLead: number
): readonly OpsBranchKey[] {
  const closing =
    input.turnsToElection != null && input.turnsToElection >= 0 && input.turnsToElection <= 8;
  switch (lever) {
    case "fundraising":
      return input.fundsAnchor < 250_000 ? ["a", "c", "b"] : ["c", "a", "b"];
    case "groundGame":
      return closing || rivalLead > 2 ? ["b", "a", "c"] : ["a", "b", "c"];
    case "mediaSpending":
      return input.favorability < 55 ? ["a", "b", "c"] : ["b", "a", "c"];
    case "oppositionResearch":
      return rivalLead > 4 ? ["a", "c", "b"] : ["c", "a", "b"];
  }
}

export function nextNpcCampaignUpgrade(
  input: NpcCampaignDecisionInput,
  lever: NpcCampaignLever,
  rivalLead: number
): UpgradeOption | null {
  const tree = treeFor(input, lever);
  if (!tree.starter) {
    const cost = getEffectiveBranchCost(lever, null, 0, input.generalPhase);
    if (!cost) return null;
    return {
      lever,
      branch: null,
      currentLevel: 0,
      nextLevel: 1,
      fundsAnchor: cost.funds,
      actions: cost.actions,
      lumpSumAnchor: cost.lumpSum ?? 0,
      effect: cost.effect,
    };
  }
  for (const branch of preferredBranches(input, lever, rivalLead)) {
    const currentLevel = tree[branch];
    const nextLevel = currentLevel + 1;
    const cost = getEffectiveBranchCost(lever, branch, nextLevel, input.generalPhase);
    if (!cost) continue;
    return {
      lever,
      branch,
      currentLevel,
      nextLevel,
      fundsAnchor: cost.funds,
      actions: cost.actions,
      lumpSumAnchor: cost.lumpSum ?? 0,
      effect: cost.effect,
    };
  }
  return null;
}

function leverScore(
  input: NpcCampaignDecisionInput,
  lever: NpcCampaignLever,
  rivalLead: number
): number {
  const ambition = clamp(finite(input.personality.ambition, 50), 0, 100);
  const ambitionBonus = (ambition - 50) / 12;
  const closing =
    input.turnsToElection != null && input.turnsToElection >= 0 && input.turnsToElection <= 8;
  const near =
    input.turnsToElection != null && input.turnsToElection >= 0 && input.turnsToElection <= 24;
  const lowFunds = input.fundsAnchor < 180_000;
  switch (lever) {
    case "fundraising":
      return 44 + (lowFunds ? 28 : 0) + ambitionBonus - (input.favorability > 70 ? 4 : 0);
    case "groundGame":
      return (
        36 +
        (near ? 18 : 0) +
        (closing ? 14 : 0) +
        (rivalLead > 0 ? 10 : 0) +
        (input.incumbent ? 4 : 0) +
        ambitionBonus
      );
    case "mediaSpending":
      return (
        38 +
        (input.favorability < 55 ? 14 : 0) +
        (near ? 10 : 0) +
        (closing ? 12 : 0) +
        ambitionBonus
      );
    case "oppositionResearch":
      return (
        16 +
        (rivalLead > 3 ? 24 : 0) +
        (rivalLead > 8 ? 10 : 0) +
        (input.incumbent && rivalLead > 0 ? 6 : 0) +
        ambitionBonus
      );
  }
}

function shouldWithdraw(input: NpcCampaignDecisionInput, rivalLead: number): boolean {
  if (!input.electionActive || input.incumbent) return false;
  if (input.turnsToElection == null || input.turnsToElection <= 0) return false;
  if (input.turnsToElection > 12) return false;
  if (input.endorsementCount > 0) return false;
  if (input.fundsAnchor >= 25_000 || input.actions >= 4) return false;
  if (input.support > 18) return false;
  if (input.rivalSupport == null || input.rivalSupport < 35) return false;
  if (rivalLead < 22) return false;
  return clamp(finite(input.personality.stubbornness, 50), 0, 100) < 70;
}

export function planNpcCampaignAction(input: NpcCampaignDecisionInput): NpcCampaignPlan {
  if (!input.electionActive) {
    return { action: "idle", fundsCostAnchor: 0, actionsCost: 0, reason: "No active election" };
  }
  if (input.turnsToElection != null && input.turnsToElection <= 0) {
    return { action: "idle", fundsCostAnchor: 0, actionsCost: 0, reason: "Voting has closed" };
  }
  if (
    input.lastActivityTurn != null &&
    input.currentTurn - input.lastActivityTurn < NPC_CAMPAIGN_ACTION_COOLDOWN_TURNS
  ) {
    return { action: "idle", fundsCostAnchor: 0, actionsCost: 0, reason: "Action cooldown" };
  }

  const rivalLead =
    input.rivalSupport != null ? finite(input.rivalSupport) - finite(input.support, 50) : 0;
  if (shouldWithdraw(input, rivalLead)) {
    return {
      action: "withdraw",
      fundsCostAnchor: 0,
      actionsCost: 0,
      reason: "Trailing badly with no funds or endorsements",
    };
  }

  const fundsAnchor = Math.max(0, finite(input.fundsAnchor));
  const actions = Math.max(0, Math.floor(finite(input.actions)));
  const reserve =
    fundsAnchor >= NPC_CAMPAIGN_FUNDS_RESERVE_ANCHOR ? NPC_CAMPAIGN_FUNDS_RESERVE_ANCHOR : 0;

  const options: UpgradeOption[] = [];
  for (const lever of LEVER_ORDER) {
    if (lever === "oppositionResearch" && input.rivalSupport == null) continue;
    const option = nextNpcCampaignUpgrade(input, lever, rivalLead);
    if (option) {
      options.push(option);
    }
  }

  let best: { option: UpgradeOption; score: number } | null = null;
  for (const option of options) {
    const score = leverScore(input, option.lever, rivalLead);
    if (!best || score > best.score) best = { option, score };
  }

  if (best && fundsAnchor >= best.option.fundsAnchor + reserve && actions >= best.option.actions) {
    return {
      action: "upgrade",
      lever: best.option.lever,
      branch: best.option.branch,
      nextLevel: best.option.nextLevel,
      fundsCostAnchor: best.option.fundsAnchor,
      actionsCost: best.option.actions,
      lumpSumAnchor: best.option.lumpSumAnchor,
      reason: `${best.option.lever} ${best.option.branch ?? "starter"}: ${best.option.effect}`,
    };
  }

  const strength = Math.max(0, finite(input.campaignStrength));
  if (strength < NPC_CAMPAIGN_STRENGTH_TARGET) {
    const points = Math.min(NPC_CAMPAIGN_PREP_POINTS, NPC_CAMPAIGN_STRENGTH_TARGET - strength);
    const prepCost = Math.round(campaignStrengthContributionCost(strength, points));
    const prepActions = campaignStrengthContributionActions(points);
    if (points > 0 && fundsAnchor >= prepCost + reserve && actions >= prepActions) {
      return {
        action: "outreach",
        fundsCostAnchor: prepCost,
        actionsCost: prepActions,
        strengthPoints: points,
        reason: "Polling and campaign preparation",
      };
    }
  }

  if (best) {
    return {
      action: "idle",
      fundsCostAnchor: 0,
      actionsCost: 0,
      reason: `Saving for ${best.option.lever}`,
    };
  }
  return {
    action: "idle",
    fundsCostAnchor: 0,
    actionsCost: 0,
    reason: "No affordable campaign step",
  };
}
