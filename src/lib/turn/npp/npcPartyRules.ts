import { clamp, roundPlatformValue } from "@/lib/countries/ter/politics/rules";

export interface NpcPartyPlatformInput {
  positions: Readonly<Record<string, number>>;
  economicLean: number;
  socialLean: number;
  policyPriorities?: readonly string[];
  ambition: number;
}

export interface NpcPartyPlatformPlan {
  changed: boolean;
  positions: Record<string, number>;
  reason: string;
}

export interface NpcPartyInvestmentInput {
  treasury: number;
  politicalStrength: number;
  politicalStrengthCap: number;
  currentBudget: number;
  leaderAmbition: number;
  electionSoon: boolean;
}

export interface NpcPartyInvestmentPlan {
  changed: boolean;
  budget: number;
  reason: string;
}

const PLATFORM_STEP = 0.06;
const PLATFORM_TOLERANCE = 0.14;
const PLATFORM_MAX_SHIFT_PER_RUN = 4;
const INVESTMENT_MAX_BUDGET = 20_000;
const INVESTMENT_MIN_TREASURY = 10_000;
const INVESTMENT_CHANGE_STEP = 1_000;

function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function targetIssues(economicLean: number, socialLean: number): Record<string, number> {
  const targets: Record<string, number> = {};
  if (economicLean < -0.15) {
    targets.ISS_LABOR = 1;
    targets.ISS_WELFARE = 1;
    targets.ISS_OWNERSHIP = 1;
    targets.ISS_TRADE = -1;
  } else if (economicLean > 0.15) {
    targets.ISS_LABOR = -1;
    targets.ISS_WELFARE = -1;
    targets.ISS_OWNERSHIP = -1;
    targets.ISS_TRADE = 1;
  }
  if (socialLean < -0.15) {
    targets.ISS_LIBERTY = 1;
    targets.ISS_IMMIGRATION = 1;
    targets.ISS_POLICING = -1;
  } else if (socialLean > 0.15) {
    targets.ISS_LIBERTY = -1;
    targets.ISS_IMMIGRATION = -1;
    targets.ISS_POLICING = 1;
  }
  return targets;
}

export function planNpcPartyPlatform(input: NpcPartyPlatformInput): NpcPartyPlatformPlan {
  const positions: Record<string, number> = { ...input.positions };
  const targets = targetIssues(
    clamp(finite(input.economicLean), -5, 5),
    clamp(finite(input.socialLean), -5, 5)
  );
  const prioritySet = new Set(input.policyPriorities ?? []);
  const orderedIssues = Object.keys(targets).sort((a, b) => {
    const aPriority = prioritySet.has(a) ? 0 : 1;
    const bPriority = prioritySet.has(b) ? 0 : 1;
    return aPriority - bPriority || a.localeCompare(b);
  });
  const ambition = clamp(finite(input.ambition, 50), 0, 100);
  const step = PLATFORM_STEP + (ambition > 75 ? 0.02 : 0);
  let shifts = 0;
  let changed = false;
  for (const issueId of orderedIssues) {
    if (shifts >= PLATFORM_MAX_SHIFT_PER_RUN) break;
    const target = targets[issueId];
    const current = finite(positions[issueId], 0);
    const gap = target - current;
    if (Math.abs(gap) <= PLATFORM_TOLERANCE) continue;
    positions[issueId] = roundPlatformValue(
      current + Math.sign(gap) * Math.min(step, Math.abs(gap))
    );
    shifts++;
    changed = true;
  }
  positions.ISS_LABOR = positions.ISS_LABOR ?? 0;
  return {
    changed,
    positions,
    reason: changed ? "Platform adjusted toward leader priorities" : "Platform already aligned",
  };
}

export interface NpcChairCandidateFacts {
  id: string;
  isAssemblyMember?: boolean;
  isCaucusMember?: boolean;
  politicalInfluence?: number;
  favorability?: number;
  ambition?: number;
}

function npcChairScore(candidate: NpcChairCandidateFacts): number {
  return (
    (candidate.isAssemblyMember ? 50 : 0) +
    (candidate.isCaucusMember ? 12 : 0) +
    clamp(finite(candidate.politicalInfluence), 0, 100) * 0.25 +
    clamp(finite(candidate.favorability, 50), 0, 100) * 0.15 +
    clamp(finite(candidate.ambition, 50), 0, 100) * 0.1
  );
}

/** Choose a party chair from active party members, preferring seated legislators. */
export function selectNpcPartyChair<T extends NpcChairCandidateFacts>(
  candidates: readonly T[]
): T | null {
  if (candidates.length === 0) return null;
  return [...candidates].sort(
    (a, b) => npcChairScore(b) - npcChairScore(a) || a.id.localeCompare(b.id)
  )[0]!;
}

/** Choose a faction chair, preferring current faction members and seated legislators. */
export function selectNpcCaucusChair<T extends NpcChairCandidateFacts>(
  candidates: readonly T[]
): T | null {
  return selectNpcPartyChair(candidates);
}

export function planNpcPartyInvestment(input: NpcPartyInvestmentInput): NpcPartyInvestmentPlan {
  const treasury = Math.max(0, finite(input.treasury));
  const strength = Math.max(0, finite(input.politicalStrength));
  const cap = Math.max(1, finite(input.politicalStrengthCap, 100));
  const currentBudget = Math.max(0, finite(input.currentBudget));
  if (strength >= cap * 0.9) {
    return currentBudget === 0
      ? { changed: false, budget: 0, reason: "Political strength reserve is full" }
      : { changed: true, budget: 0, reason: "Pause investment at reserve cap" };
  }
  if (treasury < INVESTMENT_MIN_TREASURY) {
    return currentBudget === 0
      ? { changed: false, budget: 0, reason: "Treasury reserve is too small" }
      : { changed: true, budget: 0, reason: "Release investment budget" };
  }
  const ambition = clamp(finite(input.leaderAmbition, 50), 0, 100);
  const share = 0.03 + (ambition / 100) * 0.04 + (input.electionSoon ? 0.02 : 0);
  const rawTarget = Math.min(INVESTMENT_MAX_BUDGET, Math.floor(treasury * share));
  const target = Math.max(
    0,
    Math.floor(rawTarget / INVESTMENT_CHANGE_STEP) * INVESTMENT_CHANGE_STEP
  );
  if (Math.abs(target - currentBudget) < INVESTMENT_CHANGE_STEP) {
    return { changed: false, budget: currentBudget, reason: "Investment budget is stable" };
  }
  return {
    changed: true,
    budget: target,
    reason:
      target > currentBudget
        ? "Raise lawful party investment budget"
        : "Lower party investment budget",
  };
}
