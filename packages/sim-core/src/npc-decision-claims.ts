/**
 * Claim-before-act decision scheduling — adapted from A House Divided
 * `src/lib/nppAutonomy/tier1DecisionSchedule.ts` @ 10b65b6c.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 *
 * Lorsain maps country strategic cycles → per-politician decision kinds on
 * processing ticks. Monthly career reviews remain separate.
 */

export type NpcDecisionKind =
  | "immediate"
  | "campaign"
  | "government"
  | "opposition"
  | "ministerial"
  | "relationship"
  | "career_periodic";

export type DecisionClaimSkipReason =
  | "not-due"
  | "already-completed"
  | "player-controlled"
  | "autonomy-off";

export type DecisionScheduleInput = {
  politicianId: string;
  kind: NpcDecisionKind;
  /** Processing tick (1-indexed preferred; 0 tolerated). */
  tick: number;
  /** Last completed cycle for this (politician, kind); null if never. */
  lastCompletedCycle: number | null | undefined;
  playerControlled: boolean;
  autonomyAllowed: boolean;
  /**
   * Cadence in ticks between decisions of this kind.
   * immediate=1, campaign=2, government=3, opposition=3, ministerial=2, relationship=6, career= month
   */
  intervalTicks: number;
};

export type DecisionScheduleVerdict = {
  run: boolean;
  bucket: number;
  cycle: number;
  reason?: DecisionClaimSkipReason;
  /** Persist as lastCompletedCycle after successful claim. */
  completedCycle?: number;
};

const BUCKET_SALT = "lorsain-npc-decision:";

/** Deterministic lane/bucket from politician id (AHD FNV-style). */
export function decisionBucket(politicianId: string, interval: number): number {
  const safe = Math.max(1, Math.floor(interval));
  const s = BUCKET_SALT + politicianId;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % safe;
}

export function decisionCycle(tick: number, interval: number): number {
  const safe = Math.max(1, Math.floor(interval));
  if (tick < 1) return 0;
  return Math.floor((tick - 1) / safe);
}

export function isDecisionDueTurn(
  politicianId: string,
  tick: number,
  interval: number,
): boolean {
  const safe = Math.max(1, Math.floor(interval));
  if (tick < 1) return false;
  const offset = (tick - 1) % safe;
  return offset === decisionBucket(politicianId, safe);
}

/**
 * Pure eligibility — claim layer persists watermark after this returns run:true.
 * Missed windows: later cycle still fires once if lastCompletedCycle < cycle.
 */
export function evaluateDecisionSchedule(
  input: DecisionScheduleInput,
): DecisionScheduleVerdict {
  const interval = Math.max(1, Math.floor(input.intervalTicks));
  const bucket = decisionBucket(input.politicianId, interval);
  const cycle = decisionCycle(input.tick, interval);

  if (input.playerControlled) {
    return { run: false, bucket, cycle, reason: "player-controlled" };
  }
  if (!input.autonomyAllowed) {
    return { run: false, bucket, cycle, reason: "autonomy-off" };
  }
  if (!isDecisionDueTurn(input.politicianId, input.tick, interval)) {
    return { run: false, bucket, cycle, reason: "not-due" };
  }
  const last = input.lastCompletedCycle;
  if (last != null && last >= cycle) {
    return { run: false, bucket, cycle, reason: "already-completed" };
  }
  return { run: true, bucket, cycle, completedCycle: cycle };
}

/** Default tick intervals by kind for Terena processing cadence. */
export const DEFAULT_DECISION_INTERVALS: Record<NpcDecisionKind, number> = {
  immediate: 1,
  campaign: 2,
  government: 3,
  opposition: 3,
  ministerial: 2,
  relationship: 6,
  career_periodic: 24, // ~monthly when ticksPerMonth ≈ 24–30; adjust via config
};

export type TickPassBudgets = {
  immediate: number;
  campaign: number;
  government: number;
  opposition: number;
  ministerial: number;
  relationship: number;
};

export const DEFAULT_TICK_PASS_BUDGETS: TickPassBudgets = {
  immediate: 12,
  campaign: 10,
  government: 6,
  opposition: 6,
  ministerial: 8,
  relationship: 8,
};
