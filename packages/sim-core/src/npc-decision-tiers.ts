/**
 * Tiered NPC decision scheduling for Terena.
 *
 * Adapted from A House Divided:
 * - `src/lib/nppAutonomy/tier1DecisionSchedule.ts` (bucket cadence + claim semantics)
 * - `src/lib/nppAutonomy/v6/rules/actionCadence.ts` (staggered lanes)
 * @ AHD 10b65b6c7b8c0be607a2a2011f3a99d780662e75
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 *
 * Lorsain maps tiers to political significance rather than AHD country strategy.
 * Monthly agent pass still owns execution; this module only orders and budgets.
 */

import type { TerenaOfficeSeniority } from "./career-ladder";
import { officeSeniorityRank } from "./career-ladder";

export type NpcDecisionTier = 1 | 2 | 3;

export type NpcScheduleFlags = {
  office: TerenaOfficeSeniority;
  isCandidate?: boolean;
  hasUrgentDecision?: boolean;
  inActiveNegotiation?: boolean;
  /** Filing window open / leadership vacancy / similar */
  eventDriven?: boolean;
};

/** Classify political attention tier from office + situational flags. */
export function classifyNpcDecisionTier(flags: NpcScheduleFlags): NpcDecisionTier {
  if (
    flags.hasUrgentDecision ||
    flags.inActiveNegotiation ||
    flags.eventDriven ||
    flags.office === "president" ||
    flags.office === "speaker" ||
    flags.office === "minister" ||
    flags.office === "party_leader"
  ) {
    return 1;
  }
  if (
    flags.isCandidate ||
    flags.office === "assembly" ||
    flags.office === "caucus_leader" ||
    officeSeniorityRank(flags.office) >= officeSeniorityRank("caucus_officer")
  ) {
    return 2;
  }
  return 3;
}

export type TierBudgets = {
  /** Immediate institutional actors — reviewed every eligible pass */
  tier1: number;
  /** Active participants — regular coverage */
  tier2: number;
  /** General population — fair rotation remainder */
  tier3: number;
};

export const DEFAULT_MONTHLY_TIER_BUDGETS: TierBudgets = {
  tier1: 24,
  tier2: 16,
  tier3: 16,
};

/** Deterministic lane for staggered coverage (AHD actionCadence pattern). */
export function npcScheduleLane(politicianId: string, interval = 4): number {
  let hash = 0;
  for (let i = 0; i < politicianId.length; i++) {
    hash = (hash * 31 + politicianId.charCodeAt(i)) >>> 0;
  }
  return hash % interval;
}

export function actingScheduleLane(tickIndex: number, interval = 4): number {
  return ((tickIndex % interval) + interval) % interval;
}

/**
 * Fair rotate within a list using tick as offset (existing Lorsain pattern).
 */
export function rotateSlice<T>(items: T[], tick: number, cap: number): T[] {
  if (items.length === 0) return [];
  if (items.length <= cap) return items;
  const start = ((tick % items.length) + items.length) % items.length;
  const out: T[] = [];
  for (let i = 0; i < cap; i++) {
    out.push(items[(start + i) % items.length]!);
  }
  return out;
}

export type TieredAgent<T extends { politicianId: string }> = T & {
  tier: NpcDecisionTier;
};

/**
 * Select agents for a monthly pass: all Tier-1 up to budget, then Tier-2,
 * then staggered Tier-3 rotation. Deterministic given sorted inputs + tick.
 */
export function selectTieredAgentsForPass<T extends { politicianId: string }>(
  agents: readonly TieredAgent<T>[],
  tickIndex: number,
  budgets: TierBudgets = DEFAULT_MONTHLY_TIER_BUDGETS,
): T[] {
  const t1 = agents
    .filter((a) => a.tier === 1)
    .sort((a, b) => a.politicianId.localeCompare(b.politicianId));
  const t2 = agents
    .filter((a) => a.tier === 2)
    .sort((a, b) => a.politicianId.localeCompare(b.politicianId));
  const t3 = agents
    .filter((a) => a.tier === 3)
    .sort((a, b) => a.politicianId.localeCompare(b.politicianId));

  const lane = actingScheduleLane(tickIndex);
  const t3Lane = t3.filter((a) => npcScheduleLane(a.politicianId) === lane);

  const picked: T[] = [
    ...rotateSlice(t1, tickIndex, budgets.tier1),
    ...rotateSlice(t2, tickIndex, budgets.tier2),
    ...rotateSlice(t3Lane.length ? t3Lane : t3, tickIndex, budgets.tier3),
  ];

  // De-dupe while preserving order
  const seen = new Set<string>();
  const out: T[] = [];
  for (const a of picked) {
    if (seen.has(a.politicianId)) continue;
    seen.add(a.politicianId);
    out.push(a);
  }
  return out;
}

export type ScheduleDiagnostics = {
  tier1Available: number;
  tier2Available: number;
  tier3Available: number;
  selected: number;
  selectedTier1: number;
  selectedTier2: number;
  selectedTier3: number;
  lane: number;
};

export function diagnoseTierSelection<T extends { politicianId: string }>(
  agents: readonly TieredAgent<T>[],
  selected: readonly T[],
  tickIndex: number,
): ScheduleDiagnostics {
  const selectedIds = new Set(selected.map((s) => s.politicianId));
  const byId = new Map(agents.map((a) => [a.politicianId, a.tier]));
  let selectedTier1 = 0;
  let selectedTier2 = 0;
  let selectedTier3 = 0;
  for (const id of selectedIds) {
    const t = byId.get(id);
    if (t === 1) selectedTier1 += 1;
    else if (t === 2) selectedTier2 += 1;
    else if (t === 3) selectedTier3 += 1;
  }
  return {
    tier1Available: agents.filter((a) => a.tier === 1).length,
    tier2Available: agents.filter((a) => a.tier === 2).length,
    tier3Available: agents.filter((a) => a.tier === 3).length,
    selected: selected.length,
    selectedTier1,
    selectedTier2,
    selectedTier3,
    lane: actingScheduleLane(tickIndex),
  };
}
