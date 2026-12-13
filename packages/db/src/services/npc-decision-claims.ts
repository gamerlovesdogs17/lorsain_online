/**
 * Persist claim-before-act watermarks for NPC decision kinds.
 */
import { and, eq, sql } from "drizzle-orm";
import {
  evaluateDecisionSchedule,
  DEFAULT_DECISION_INTERVALS,
  type NpcDecisionKind,
  type DecisionScheduleVerdict,
} from "@lorsain/sim-core";
import type { Database } from "../index";
import { npcDecisionWatermarks, politicians } from "../schema";

export async function readDecisionWatermark(
  db: Database,
  politicianId: string,
  kind: NpcDecisionKind,
): Promise<number | null> {
  const [row] = await db
    .select({ lastCompletedCycle: npcDecisionWatermarks.lastCompletedCycle })
    .from(npcDecisionWatermarks)
    .where(
      and(
        eq(npcDecisionWatermarks.politicianId, politicianId),
        eq(npcDecisionWatermarks.kind, kind),
      ),
    )
    .limit(1);
  return row ? Number(row.lastCompletedCycle) : null;
}

/**
 * Evaluate schedule then CAS-claim the cycle. Returns run:false if lost race.
 */
export async function claimNpcDecisionSlot(
  db: Database,
  opts: {
    politicianId: string;
    kind: NpcDecisionKind;
    tick: number;
    autonomyAllowed: boolean;
    intervalTicks?: number;
  },
): Promise<DecisionScheduleVerdict> {
  const [pol] = await db
    .select({ isNpc: politicians.isNpc, activityStatus: politicians.activityStatus })
    .from(politicians)
    .where(eq(politicians.id, opts.politicianId))
    .limit(1);
  const playerControlled = !pol?.isNpc;
  if (playerControlled || pol?.activityStatus !== "active") {
    return {
      run: false,
      bucket: 0,
      cycle: 0,
      reason: "player-controlled",
    };
  }

  const interval = opts.intervalTicks ?? DEFAULT_DECISION_INTERVALS[opts.kind];
  const last = await readDecisionWatermark(db, opts.politicianId, opts.kind);
  const verdict = evaluateDecisionSchedule({
    politicianId: opts.politicianId,
    kind: opts.kind,
    tick: opts.tick,
    lastCompletedCycle: last,
    playerControlled: false,
    autonomyAllowed: opts.autonomyAllowed,
    intervalTicks: interval,
  });
  if (!verdict.run || verdict.completedCycle == null) return verdict;

  const cycle = verdict.completedCycle;
  // Insert-or-bump only when watermark is behind
  const existing = await db
    .select({ id: npcDecisionWatermarks.id, lastCompletedCycle: npcDecisionWatermarks.lastCompletedCycle })
    .from(npcDecisionWatermarks)
    .where(
      and(
        eq(npcDecisionWatermarks.politicianId, opts.politicianId),
        eq(npcDecisionWatermarks.kind, opts.kind),
      ),
    )
    .limit(1);

  if (!existing[0]) {
    try {
      await db.insert(npcDecisionWatermarks).values({
        politicianId: opts.politicianId,
        kind: opts.kind,
        lastCompletedCycle: cycle,
      });
      return verdict;
    } catch {
      return { run: false, bucket: verdict.bucket, cycle: verdict.cycle, reason: "already-completed" };
    }
  }

  const [upd] = await db
    .update(npcDecisionWatermarks)
    .set({
      lastCompletedCycle: cycle,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(npcDecisionWatermarks.id, existing[0].id),
        sql`${npcDecisionWatermarks.lastCompletedCycle} < ${cycle}`,
      ),
    )
    .returning({ id: npcDecisionWatermarks.id });

  if (!upd) {
    return { run: false, bucket: verdict.bucket, cycle: verdict.cycle, reason: "already-completed" };
  }
  return verdict;
}
