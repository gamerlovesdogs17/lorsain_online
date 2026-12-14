/**
 * Authoritative processing-tick advance — shared by sim-worker and headless sim.
 *
 * Extracted from apps/sim-worker so long-horizon balance runs use the same
 * month-boundary statistics + monthly political ledger paths as production.
 *
 * Headless mode: pass `forceDue: true` to ignore wall-clock due times
 * (isolated DBs only — never point at production).
 */
import { and, eq, sql } from "drizzle-orm";
import {
  advanceGameDateByMonths,
  isMonthBoundaryProcessingTick,
  nextDueAfterIntervalHours,
  processingIntervalHours,
  processingTickIndexFromMonthIndex,
  processingTicksPerMonth,
} from "@lorsain/sim-core";
import type { Database } from "../index";
import { worldState } from "../schema";
import { readMeta } from "./world-metadata";

export type ProcessingTickMeta = {
  tickLockUntil?: string;
  tickLockHolder?: string;
  nextTickDueAt?: string;
  nextProcessingDueAt?: string;
  processingTickIndex?: number;
  worldInitialized?: boolean;
  paused?: boolean;
  officialStartedAt?: string;
  pendingStatisticsTick?: number;
  pendingMonthlyPoliticalTick?: number;
  monthlyPoliticalLedger?: Record<string, unknown>;
};

export type AdvanceProcessingResult = {
  advanced: boolean;
  processingAdvanced?: boolean;
  monthAdvanced?: boolean;
  tickIndex?: number;
  processingTickIndex?: number;
  gameDate?: string;
  reason?: string;
};

export type AdvanceProcessingOpts = {
  workerId: string;
  /** When true, skip the wall-clock due check (headless / QA only). */
  forceDue?: boolean;
  now?: Date;
  logPrefix?: string;
};

export async function maybeAdvanceProcessingTick(
  db: Database,
  opts: AdvanceProcessingOpts,
): Promise<AdvanceProcessingResult> {
  const log = opts.logPrefix ?? "[processing-advance]";
  const workerId = opts.workerId;
  const rows = await db.select().from(worldState).limit(1);
  const ws = rows[0];
  if (!ws) return { advanced: false, reason: "no_world" };

  const meta = readMeta(ws.metadata) as ProcessingTickMeta;
  if (meta.worldInitialized !== true) {
    return { advanced: false, reason: "world_not_initialized" };
  }
  if (!meta.officialStartedAt) {
    return { advanced: false, reason: "awaiting_launch" };
  }
  if (meta.paused === true) {
    return { advanced: false, reason: "world_paused" };
  }

  const now = opts.now ?? new Date();
  const intervalH = processingIntervalHours();

  let dueAt: Date;
  if (meta.nextProcessingDueAt) {
    dueAt = new Date(meta.nextProcessingDueAt);
  } else if (meta.nextTickDueAt) {
    dueAt = new Date(meta.nextTickDueAt);
  } else if (ws.lastTickAt) {
    dueAt = new Date(new Date(ws.lastTickAt).getTime() + intervalH * 3_600_000);
  } else {
    dueAt = new Date(now.getTime() + intervalH * 3_600_000);
  }

  if (!opts.forceDue && now.getTime() < dueAt.getTime()) {
    return {
      advanced: false,
      reason: "not_due",
      tickIndex: ws.tickIndex,
      gameDate: ws.gameDate,
    };
  }

  if (meta.tickLockUntil && meta.tickLockHolder && meta.tickLockHolder !== workerId) {
    if (new Date(meta.tickLockUntil).getTime() > now.getTime()) {
      return { advanced: false, reason: "locked" };
    }
  }

  const lockUntil = new Date(now.getTime() + 60_000).toISOString();
  const priorProcessing =
    typeof meta.processingTickIndex === "number" && Number.isFinite(meta.processingTickIndex)
      ? meta.processingTickIndex
      : processingTickIndexFromMonthIndex(ws.tickIndex);
  const nextProcessing = priorProcessing + 1;
  const monthBoundary = isMonthBoundaryProcessingTick(nextProcessing);
  const nextMonthIndex = monthBoundary ? ws.tickIndex + 1 : ws.tickIndex;
  const nextDate = monthBoundary ? advanceGameDateByMonths(ws.gameDate, 1) : ws.gameDate;
  const nextProcessingDue = nextDueAfterIntervalHours(
    meta.nextProcessingDueAt ?? meta.nextTickDueAt ?? null,
    now.getTime(),
    intervalH,
  );
  const ticksIntoMonth = nextProcessing % processingTicksPerMonth();
  const ticksUntilMonth =
    ticksIntoMonth === 0 ? processingTicksPerMonth() : processingTicksPerMonth() - ticksIntoMonth;
  const nextMonthDue = new Date(
    new Date(nextProcessingDue).getTime() + (ticksUntilMonth - 1) * intervalH * 3_600_000,
  ).toISOString();

  const { advanceStatisticsForTick, recoverPendingStatistics } = await import(
    "./statistics-authoritative"
  );
  const { recoverPendingMonthlyPolitical } = await import("./monthly-political-ledger");

  if (monthBoundary) {
    try {
      await recoverPendingStatistics(db);
    } catch (err) {
      console.error(`${log} statistics recovery failed; processing will not advance`, err);
      return { advanced: false, reason: "stats_recovery_failed" };
    }
    try {
      await recoverPendingMonthlyPolitical(db);
    } catch (err) {
      console.error(`${log} monthly political recovery failed; processing will not advance`, err);
      return { advanced: false, reason: "monthly_political_recovery_failed" };
    }
  }

  const claimed = await db.transaction(async (tx) => {
    await tx.execute(sql`select id from world_state where id = ${ws.id} for update`);
    const fresh = (await tx.select().from(worldState).where(eq(worldState.id, ws.id)).limit(1))[0];
    if (!fresh) return null;
    const freshMeta = readMeta(fresh.metadata) as ProcessingTickMeta;
    if (!freshMeta.officialStartedAt) return { awaiting_launch: true as const };
    if (freshMeta.paused === true) return { paused: true as const };

    const freshProcessing =
      typeof freshMeta.processingTickIndex === "number" &&
      Number.isFinite(freshMeta.processingTickIndex)
        ? freshMeta.processingTickIndex
        : processingTickIndexFromMonthIndex(fresh.tickIndex);
    if (freshProcessing !== priorProcessing || fresh.tickIndex !== ws.tickIndex) {
      return { lost: true as const };
    }
    if (monthBoundary && freshMeta.pendingStatisticsTick != null) {
      return { stats_pending: true as const };
    }
    if (monthBoundary && freshMeta.pendingMonthlyPoliticalTick != null) {
      return { monthly_pending: true as const };
    }

    const priorLedger =
      freshMeta.monthlyPoliticalLedger && typeof freshMeta.monthlyPoliticalLedger === "object"
        ? { ...freshMeta.monthlyPoliticalLedger }
        : {};

    const nextMeta: Record<string, unknown> = {
      ...freshMeta,
      worldInitialized: true,
      tickLockHolder: workerId,
      tickLockUntil: lockUntil,
      processingTickIndex: nextProcessing,
      nextProcessingDueAt: nextProcessingDue,
      nextTickDueAt: nextMonthDue,
      lastTickWorker: workerId,
      lastProcessingAt: now.toISOString(),
    };

    if (monthBoundary) {
      priorLedger[String(nextMonthIndex)] = {
        tickIndex: nextMonthIndex,
        gameDate: nextDate,
        steps: { polls: false, salience: false, npc: false, platforms: false },
      };
      nextMeta.pendingStatisticsTick = nextMonthIndex;
      nextMeta.pendingStatisticsGameDate = nextDate;
      nextMeta.pendingMonthlyPoliticalTick = nextMonthIndex;
      nextMeta.pendingMonthlyPoliticalGameDate = nextDate;
      nextMeta.monthlyPoliticalLedger = priorLedger;
    }

    const [row] = await tx
      .update(worldState)
      .set({
        tickIndex: nextMonthIndex,
        gameDate: nextDate,
        lastTickAt: monthBoundary ? now.toISOString() : fresh.lastTickAt,
        metadata: nextMeta,
      })
      .where(and(eq(worldState.id, fresh.id), eq(worldState.tickIndex, fresh.tickIndex)))
      .returning({ tickIndex: worldState.tickIndex, gameDate: worldState.gameDate });

    return row
      ? {
          advanced: true as const,
          monthAdvanced: monthBoundary,
          processingTickIndex: nextProcessing,
          ...row,
        }
      : { lost: true as const };
  });

  if (!claimed || "paused" in claimed) {
    return { advanced: false, reason: "world_paused" };
  }
  if ("awaiting_launch" in claimed) {
    return { advanced: false, reason: "awaiting_launch" };
  }
  if ("lost" in claimed) {
    return { advanced: false, reason: "lost_race" };
  }
  if ("stats_pending" in claimed) {
    return { advanced: false, reason: "stats_pending" };
  }
  if ("monthly_pending" in claimed) {
    return { advanced: false, reason: "monthly_political_pending" };
  }

  if (claimed.monthAdvanced) {
    try {
      const written = await advanceStatisticsForTick(db, claimed.tickIndex, claimed.gameDate);
      if (!written.advanced && written.reason !== "already") {
        console.error(`${log} statistics write did not complete`, written);
        return {
          advanced: false,
          reason: "stats_write_incomplete",
          tickIndex: claimed.tickIndex,
          gameDate: claimed.gameDate,
        };
      }
    } catch (err) {
      console.error(`${log} statistics write failed; pending ledger retained`, err);
      return {
        advanced: false,
        reason: "stats_write_failed",
        tickIndex: claimed.tickIndex,
        gameDate: claimed.gameDate,
      };
    }

    try {
      const { markMonthlyPoliticalPending, processMonthlyPoliticalSystems } = await import(
        "./monthly-political-ledger"
      );
      await markMonthlyPoliticalPending(db, claimed.tickIndex, claimed.gameDate);
      const monthly = await processMonthlyPoliticalSystems(db, {
        tickIndex: claimed.tickIndex,
        gameDate: claimed.gameDate,
      });
      if (!monthly.ok) {
        console.error(`${log} monthly political systems incomplete`, monthly);
        return {
          advanced: false,
          reason: "monthly_political_incomplete",
          tickIndex: claimed.tickIndex,
          gameDate: claimed.gameDate,
        };
      }
    } catch (err) {
      console.error(`${log} monthly political systems failed; ledger retained`, err);
      return {
        advanced: false,
        reason: "monthly_political_failed",
        tickIndex: claimed.tickIndex,
        gameDate: claimed.gameDate,
      };
    }
  }

  // Per-tick NPC decisions (immediate / campaign / government) — not monthly-only
  try {
    const { runProcessingTickNpcPass } = await import("./npc-tick-pass");
    await runProcessingTickNpcPass(db, {
      tickIndex: claimed.tickIndex,
      gameDate: claimed.gameDate,
    });
  } catch (err) {
    console.error(`${log} npc tick pass failed (non-fatal for tick claim)`, err);
  }

  // Election window transitions + due resolves (shared with worker)
  try {
    const { runElectionLifecyclePass } = await import("./election-lifecycle-authoritative");
    await runElectionLifecyclePass(db, { workerId });
  } catch (err) {
    console.error(`${log} election lifecycle pass failed (non-fatal)`, err);
  }

  return {
    advanced: true,
    processingAdvanced: true,
    monthAdvanced: claimed.monthAdvanced === true,
    tickIndex: claimed.tickIndex,
    processingTickIndex: claimed.processingTickIndex,
    gameDate: claimed.gameDate,
  };
}

/** Advance N processing ticks with forceDue (headless). Stops on first failure. */
export async function headlessAdvanceProcessingTicks(
  db: Database,
  opts: { ticks: number; workerId?: string; seed?: string },
): Promise<{
  advanced: number;
  months: number;
  last: AdvanceProcessingResult | null;
  stoppedReason?: string;
}> {
  const { advanceInjectedClock, ensureInjectedClock, readSimulationClockFromMeta } = await import(
    "@lorsain/sim-core"
  );
  const { updateWorldMetadata } = await import("./world-metadata");

  // Ensure headless runs drive an injected clock from the first tick
  await updateWorldMetadata(db, (meta) => ensureInjectedClock(meta));

  const workerId = opts.workerId ?? `headless-${opts.seed ?? "run"}-${process.pid}`;
  let advanced = 0;
  let months = 0;
  let last: AdvanceProcessingResult | null = null;
  for (let i = 0; i < opts.ticks; i++) {
    last = await maybeAdvanceProcessingTick(db, {
      workerId,
      forceDue: true,
      logPrefix: "[headless-sim]",
    });
    if (!last.advanced) {
      return { advanced, months, last, stoppedReason: last.reason };
    }
    advanced += 1;
    if (last.monthAdvanced) months += 1;

    // Keep institutional wall-deadlines coherent with accelerated ticks
    await updateWorldMetadata(db, (meta) => {
      const prior = readSimulationClockFromMeta(meta);
      const next = advanceInjectedClock(prior, {
        ticksAdvanced: 1,
        tickIndexAfter: last!.tickIndex ?? prior?.lastTickIndex ?? 0,
      });
      return { ...meta, simulationClock: next };
    });
  }
  return { advanced, months, last };
}

/** Convenience: advance approximately `months` in-game months (ticksPerMonth each). */
export async function headlessAdvanceMonths(
  db: Database,
  opts: { months: number; workerId?: string; seed?: string },
) {
  const per = processingTicksPerMonth();
  return headlessAdvanceProcessingTicks(db, {
    ticks: Math.max(0, Math.floor(opts.months) * per),
    workerId: opts.workerId,
    seed: opts.seed,
  });
}
