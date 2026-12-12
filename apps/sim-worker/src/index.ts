/**
 * Simulation worker — Phase 2B hardening + Phase 5A production guards.
 *
 * CRITICAL (DEF-001): Worker poll interval ≠ simulation tick advance.
 * - Poll frequently for due elections / commands.
 * - Advance the in-game calendar only when a scheduled daily tick is due (UTC),
 *   or via authorized manual_tick / advance_tick commands in non-production.
 *
 * DEF-002: Unknown command types fail (not silent success).
 * DEF-003: Stranded "processing" commands older than STALE_MS are requeued.
 *
 * Phase 5A: Refuse tick advance when world is not initialized.
 * Inactivity notice/retire hooks use WORLD_CONFIG.population real-day windows.
 * Reserve NPCs are excluded from election/appointment simulation queries.
 */
import { createDb } from "@lorsain/db";
import { bills, elections, electionWindows, simCommands, worldState } from "@lorsain/db/schema";
import { resolveElectionAuthoritative } from "@lorsain/db/services/resolve-election";
import {
  resolveDueLegislativeVotes,
  npcPresidentialDecision,
} from "@lorsain/db/services/legislature";
import {
  applyDuePresidentialAssumptions,
  npcIntroducePriorityBill,
  pickNpcLegislativeInitiator,
  ensureDefaultPortfolios,
  resolveDueInstitutionalVotes,
} from "@lorsain/db/services/executive";
import {
  processInactivityNotices,
  processInactivityRetirements,
} from "@lorsain/db/services/population";
import {
  advanceGameDateByMonths,
  nextScheduledTickAfter,
  isMonthBoundaryProcessingTick,
  processingTickIndexFromMonthIndex,
  nextDueAfterIntervalHours,
  processingIntervalHours,
  processingTicksPerMonth,
} from "@lorsain/sim-core";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { updateWorldMetadata } from "@lorsain/db/services/world-metadata";
import { and, eq, isNull, lt, ne, or, sql } from "drizzle-orm";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[sim-worker] DATABASE_URL required");
  process.exit(1);
}

const isProd = process.env.NODE_ENV === "production";

if (isProd && process.env.DEV_FAST_ELECTIONS === "true") {
  console.error("[sim-worker] DEV_FAST_ELECTIONS must not be enabled in production");
  process.exit(1);
}
if (isProd && process.env.ALLOW_ACCELERATED_TICKS === "true") {
  console.error("[sim-worker] ALLOW_ACCELERATED_TICKS must not be enabled in production");
  process.exit(1);
}

const db = createDb(url);

/** How often the worker wakes to poll — NOT how often the world advances. */
const POLL_INTERVAL_MS = Number(process.env.WORKER_POLL_INTERVAL_MS ?? process.env.WORKER_INTERVAL_MS ?? 5000);
const STALE_COMMAND_MS = Number(process.env.STALE_COMMAND_MS ?? 5 * 60_000);
const MAX_CATCHUP_TICKS = Number(process.env.MAX_CATCHUP_TICKS ?? (isProd ? 3 : 24));
const ALLOW_MANUAL_TICKS = !isProd || process.env.ALLOW_ADMIN_MANUAL_TICKS === "true";
const WORKER_ID = process.env.WORKER_ID ?? `worker-${process.pid}-${Date.now().toString(36)}`;

let loopRunning = false;
let lastWaitLogAt = 0;
let consecutiveWaitCycles = 0;
/** Bounded backoff while schema/world/DB are not ready (ms). */
let waitBackoffMs = 0;
/** Earliest wall-clock time for the next readiness/simulation attempt. */
let nextAttemptAt = 0;
const WAIT_BACKOFF_MIN_MS = 5_000;
const WAIT_BACKOFF_MAX_MS = 60_000;
const WAIT_LOG_INTERVAL_MS = 60_000;

type TickMeta = {
  tickLockUntil?: string;
  tickLockHolder?: string;
  /** @deprecated Prefer nextProcessingDueAt; kept as monthly-boundary hint for older UIs. */
  nextTickDueAt?: string;
  nextProcessingDueAt?: string;
  processingTickIndex?: number;
  worldInitialized?: boolean;
  paused?: boolean;
  officialStartedAt?: string;
  pendingStatisticsTick?: number;
  pendingMonthlyPoliticalTick?: number;
};

function readMeta(raw: unknown): TickMeta {
  if (raw && typeof raw === "object") return raw as TickMeta;
  return {};
}

function pgErrorCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const code = (err as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

function isMissingSchemaError(err: unknown): boolean {
  const code = pgErrorCode(err);
  if (code === "42P01") return true; // undefined_table
  const msg = String((err as { message?: string })?.message ?? err);
  return /relation ["'].+["'] does not exist/i.test(msg);
}

function isTransientDbError(err: unknown): boolean {
  const code = pgErrorCode(err);
  if (code && ["57P01", "57P03", "08000", "08003", "08006", "08001", "53300", "40001"].includes(code)) {
    return true;
  }
  const msg = String((err as { message?: string })?.message ?? err).toLowerCase();
  return (
    msg.includes("econnrefused") ||
    msg.includes("connection terminated") ||
    msg.includes("timeout") ||
    msg.includes("too many clients") ||
    msg.includes("the database system is starting up") ||
    msg.includes("the database system is shutting down")
  );
}

function noteWait(reason: string) {
  consecutiveWaitCycles += 1;
  waitBackoffMs = Math.min(
    WAIT_BACKOFF_MAX_MS,
    Math.max(WAIT_BACKOFF_MIN_MS, waitBackoffMs ? waitBackoffMs * 2 : WAIT_BACKOFF_MIN_MS),
  );
  nextAttemptAt = Date.now() + waitBackoffMs;
  const now = Date.now();
  if (now - lastWaitLogAt >= WAIT_LOG_INTERVAL_MS || consecutiveWaitCycles === 1) {
    console.warn(
      `[sim-worker] waiting (${reason}); backoff=${waitBackoffMs}ms. ` +
        `Web preDeploy owns migrate + prod:init — worker will not create schema or seed.`,
    );
    lastWaitLogAt = now;
  }
}

function noteReady() {
  if (consecutiveWaitCycles > 0) {
    console.log(`[sim-worker] world ready after ${consecutiveWaitCycles} wait cycle(s) — starting simulation poll`);
  }
  consecutiveWaitCycles = 0;
  waitBackoffMs = 0;
  nextAttemptAt = 0;
}

/**
 * Readiness only — never migrates or seeds.
 * Distinguishes missing schema, uninitialized world, and transient DB errors.
 */
async function checkWorldInitialized(): Promise<{
  ready: boolean;
  reason?: string;
}> {
  try {
    const rows = await db
      .select({ id: worldState.id, metadata: worldState.metadata })
      .from(worldState)
      .limit(1);
    if (!rows[0]) return { ready: false, reason: "no_world_state_row" };
    const meta = readMeta(rows[0].metadata);
    if (meta.worldInitialized !== true) {
      return { ready: false, reason: "world_not_initialized" };
    }
    return { ready: true };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return { ready: false, reason: "schema_missing" };
    }
    if (isTransientDbError(err)) {
      return { ready: false, reason: "db_unavailable" };
    }
    throw err;
  }
}

/** Requeue stranded processing commands using claim lease, not createdAt (DEF-003). */
async function recoverStaleCommands() {
  const cutoff = new Date(Date.now() - STALE_COMMAND_MS);
  const result = await db
    .update(simCommands)
    .set({
      status: "pending",
      claimedAt: null,
      errorMessage: "requeued_after_stale_processing",
    })
    .where(
      and(
        eq(simCommands.status, "processing"),
        or(
          and(sql`${simCommands.claimedAt} is not null`, lt(simCommands.claimedAt, cutoff)),
          // Legacy rows without claimedAt: fall back to createdAt only if very old
          and(isNull(simCommands.claimedAt), lt(simCommands.createdAt, cutoff)),
        ),
      ),
    )
    .returning({ id: simCommands.id });
  if (result.length) {
    console.warn(`[sim-worker] requeued ${result.length} stale processing command(s)`);
  }
}

/**
 * Phase 6.3: advance at most one *processing* tick if due (hourly by default).
 * Calendar month + monthly effects advance only on processing-tick month boundaries
 * (ticksPerMonth, default 24). world_state.tickIndex remains the month index.
 */
async function maybeAdvanceProcessingTick(): Promise<{
  advanced: boolean;
  processingAdvanced?: boolean;
  monthAdvanced?: boolean;
  tickIndex?: number;
  processingTickIndex?: number;
  gameDate?: string;
  reason?: string;
}> {
  const rows = await db.select().from(worldState).limit(1);
  const ws = rows[0];
  if (!ws) return { advanced: false, reason: "no_world" };

  const meta = readMeta(ws.metadata) as TickMeta;
  if (meta.worldInitialized !== true) {
    return { advanced: false, reason: "world_not_initialized" };
  }
  if (!meta.officialStartedAt) {
    return { advanced: false, reason: "awaiting_launch" };
  }
  if (meta.paused === true) {
    return { advanced: false, reason: "world_paused" };
  }

  const now = new Date();
  const intervalH = processingIntervalHours();

  let dueAt: Date;
  if (meta.nextProcessingDueAt) {
    dueAt = new Date(meta.nextProcessingDueAt);
  } else if (meta.nextTickDueAt) {
    // Legacy monthly due — treat as next processing due so pause/resume remaining time is preserved.
    dueAt = new Date(meta.nextTickDueAt);
  } else if (ws.lastTickAt) {
    dueAt = new Date(new Date(ws.lastTickAt).getTime() + intervalH * 3_600_000);
  } else {
    dueAt = new Date(now.getTime() + intervalH * 3_600_000);
  }

  if (now.getTime() < dueAt.getTime()) {
    return {
      advanced: false,
      reason: "not_due",
      tickIndex: ws.tickIndex,
      gameDate: ws.gameDate,
    };
  }

  if (meta.tickLockUntil && meta.tickLockHolder && meta.tickLockHolder !== WORKER_ID) {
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
  // Keep nextTickDueAt aligned to the next monthly boundary for older UIs.
  const ticksIntoMonth = nextProcessing % processingTicksPerMonth();
  const ticksUntilMonth =
    ticksIntoMonth === 0 ? processingTicksPerMonth() : processingTicksPerMonth() - ticksIntoMonth;
  const nextMonthDue = new Date(
    new Date(nextProcessingDue).getTime() + (ticksUntilMonth - 1) * intervalH * 3_600_000,
  ).toISOString();

  const { advanceStatisticsForTick, recoverPendingStatistics } = await import(
    "@lorsain/db/services/statistics-authoritative"
  );
  const { recoverPendingMonthlyPolitical } = await import(
    "@lorsain/db/services/monthly-political-ledger"
  );

  if (monthBoundary) {
    try {
      await recoverPendingStatistics(db);
    } catch (err) {
      console.error("[sim-worker] statistics recovery failed; processing will not advance", err);
      return { advanced: false, reason: "stats_recovery_failed" };
    }
    try {
      await recoverPendingMonthlyPolitical(db);
    } catch (err) {
      console.error(
        "[sim-worker] monthly political recovery failed; processing will not advance",
        err,
      );
      return { advanced: false, reason: "monthly_political_recovery_failed" };
    }
  }

  const claimed = await db.transaction(async (tx) => {
    await tx.execute(sql`select id from world_state where id = ${ws.id} for update`);
    const fresh = (await tx.select().from(worldState).where(eq(worldState.id, ws.id)).limit(1))[0];
    if (!fresh) return null;
    const freshMeta = readMeta(fresh.metadata) as TickMeta;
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
      freshMeta &&
      typeof freshMeta === "object" &&
      (freshMeta as { monthlyPoliticalLedger?: Record<string, unknown> }).monthlyPoliticalLedger
        ? {
            ...((freshMeta as { monthlyPoliticalLedger?: Record<string, unknown> })
              .monthlyPoliticalLedger ?? {}),
          }
        : {};

    const nextMeta: Record<string, unknown> = {
      ...freshMeta,
      worldInitialized: true,
      tickLockHolder: WORKER_ID,
      tickLockUntil: lockUntil,
      processingTickIndex: nextProcessing,
      nextProcessingDueAt: nextProcessingDue,
      nextTickDueAt: nextMonthDue,
      lastTickWorker: WORKER_ID,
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
        console.error("[sim-worker] statistics write did not complete", written);
        return {
          advanced: false,
          reason: "stats_write_incomplete",
          tickIndex: claimed.tickIndex,
          gameDate: claimed.gameDate,
        };
      }
    } catch (err) {
      console.error("[sim-worker] statistics write failed; pending ledger retained", err);
      return {
        advanced: false,
        reason: "stats_write_failed",
        tickIndex: claimed.tickIndex,
        gameDate: claimed.gameDate,
      };
    }

    try {
      const { markMonthlyPoliticalPending, processMonthlyPoliticalSystems } = await import(
        "@lorsain/db/services/monthly-political-ledger"
      );
      await markMonthlyPoliticalPending(db, claimed.tickIndex, claimed.gameDate);
      const monthly = await processMonthlyPoliticalSystems(db, {
        tickIndex: claimed.tickIndex,
        gameDate: claimed.gameDate,
      });
      if (!monthly.ok) {
        console.error("[sim-worker] monthly political systems incomplete", monthly);
        return {
          advanced: false,
          reason: "monthly_political_incomplete",
          tickIndex: claimed.tickIndex,
          gameDate: claimed.gameDate,
        };
      }
    } catch (err) {
      console.error("[sim-worker] monthly political systems failed; ledger retained", err);
      return {
        advanced: false,
        reason: "monthly_political_failed",
        tickIndex: claimed.tickIndex,
        gameDate: claimed.gameDate,
      };
    }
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

/** Catch up a bounded number of missed *processing* ticks (hourly). */
async function catchUpMissedTicks() {
  let advanced = 0;
  let months = 0;
  for (let i = 0; i < MAX_CATCHUP_TICKS; i++) {
    const result = await maybeAdvanceProcessingTick();
    if (!result.advanced) break;
    advanced += 1;
    if (result.monthAdvanced) months += 1;
    console.log(
      `[sim-worker] processing tick → p=${result.processingTickIndex} month=${result.tickIndex} ${result.gameDate}` +
        (result.monthAdvanced ? " [month boundary]" : ""),
    );
  }
  return { processing: advanced, months };
}

async function processDueElections() {
  const now = new Date();
  const due = await db
    .select({ electionId: electionWindows.electionId })
    .from(electionWindows)
    .innerJoin(elections, eq(electionWindows.electionId, elections.id))
    .where(
      and(
        lt(electionWindows.votingClosesAt, now),
        isNull(elections.resolvedAt),
        ne(elections.status, "resolved"),
        ne(elections.status, "counting"),
      ),
    )
    .limit(10);

  let resolved = 0;
  for (const row of due) {
    const result = await resolveElectionAuthoritative(db, row.electionId, WORKER_ID);
    if (result.ok && !result.alreadyResolved) resolved += 1;
    if (!result.ok) console.error("[sim-worker] election resolve failed", row.electionId, result.error);
  }
  return resolved;
}

async function refreshElectionStatuses() {
  const open = await db
    .select({
      id: elections.id,
      status: elections.status,
      filingOpensAt: electionWindows.filingOpensAt,
      filingClosesAt: electionWindows.filingClosesAt,
      campaignClosesAt: electionWindows.campaignClosesAt,
      votingClosesAt: electionWindows.votingClosesAt,
    })
    .from(elections)
    .innerJoin(electionWindows, eq(elections.id, electionWindows.electionId))
    .where(isNull(elections.resolvedAt))
    .limit(50);

  const now = Date.now();
  for (const e of open) {
    let next = e.status;
    if (now < e.filingOpensAt.getTime()) next = "upcoming";
    else if (now < e.filingClosesAt.getTime()) next = "filing";
    else if (now < e.campaignClosesAt.getTime()) next = "campaign";
    else if (now < e.votingClosesAt.getTime()) next = "voting";
    else next = "awaiting_count";
    if (next !== e.status && e.status !== "counting") {
      await db.update(elections).set({ status: next }).where(eq(elections.id, e.id));
    }
  }
}

async function processPendingCommands() {
  await recoverStaleCommands();

  const pending = await db
    .select()
    .from(simCommands)
    .where(eq(simCommands.status, "pending"))
    .limit(25);

  for (const cmd of pending) {
    try {
      const claimed = await db
        .update(simCommands)
        .set({ status: "processing", claimedAt: new Date() })
        .where(and(eq(simCommands.id, cmd.id), eq(simCommands.status, "pending")))
        .returning({ id: simCommands.id });
      if (!claimed[0]) continue;

      if (cmd.type === "manual_tick" || cmd.type === "advance_tick") {
        if (!ALLOW_MANUAL_TICKS) {
          await db
            .update(simCommands)
            .set({
              status: "failed",
              processedAt: new Date(),
              errorMessage: "manual ticks forbidden in this environment",
            })
            .where(eq(simCommands.id, cmd.id));
          continue;
        }
        const ready = await checkWorldInitialized();
        if (!ready.ready) {
          await db
            .update(simCommands)
            .set({
              status: "failed",
              processedAt: new Date(),
              errorMessage: `world_not_initialized:${ready.reason}`,
            })
            .where(eq(simCommands.id, cmd.id));
          continue;
        }
        // Manual ticks force one *calendar month* advance (dev/admin only) — not hourly.
        const rows = await db.select().from(worldState).limit(1);
        const ws = rows[0];
        if (!ws) throw new Error("no world");
        const nextTick = ws.tickIndex + 1;
        const nextDate = advanceGameDateByMonths(ws.gameDate, 1);
        const now = new Date();
        const claimed = await db
          .update(worldState)
          .set({
            tickIndex: nextTick,
            gameDate: nextDate,
            lastTickAt: now.toISOString(),
          })
          .where(and(eq(worldState.id, ws.id), eq(worldState.tickIndex, ws.tickIndex)))
          .returning({ id: worldState.id });
        if (claimed[0]) {
          await updateWorldMetadata(db, (meta) => {
            const priorP =
              typeof meta.processingTickIndex === "number" && Number.isFinite(meta.processingTickIndex)
                ? meta.processingTickIndex
                : processingTickIndexFromMonthIndex(ws.tickIndex);
            const nextP = processingTickIndexFromMonthIndex(nextTick);
            return {
              ...meta,
              worldInitialized: true,
              processingTickIndex: Math.max(priorP, nextP),
              nextProcessingDueAt: nextDueAfterIntervalHours(null, now.getTime(), processingIntervalHours()),
              nextTickDueAt: nextScheduledTickAfter(now).toISOString(),
              lastManualTick: true,
              lastTickWorker: WORKER_ID,
            };
          });
        }
        await db
          .update(simCommands)
          .set({
            status: "done",
            processedAt: new Date(),
            result: { ok: true, type: cmd.type, tickIndex: nextTick, gameDate: nextDate },
          })
          .where(eq(simCommands.id, cmd.id));
        continue;
      }

      if (cmd.type === "resolve_election") {
        const payload = (cmd.payload ?? {}) as { electionId?: string };
        if (payload.electionId) {
          const result = await resolveElectionAuthoritative(db, payload.electionId, WORKER_ID);
          await db
            .update(simCommands)
            .set({
              status: result.ok ? "done" : "failed",
              processedAt: new Date(),
              result,
              errorMessage: result.ok ? null : result.error,
            })
            .where(eq(simCommands.id, cmd.id));
        } else {
          const count = await processDueElections();
          await db
            .update(simCommands)
            .set({
              status: "done",
              processedAt: new Date(),
              result: { ok: true, type: cmd.type, resolved: count },
            })
            .where(eq(simCommands.id, cmd.id));
        }
        continue;
      }

      // DEF-002: unknown types must fail
      await db
        .update(simCommands)
        .set({
          status: "failed",
          processedAt: new Date(),
          errorMessage: `unknown_command_type:${cmd.type}`,
          result: { ok: false, type: cmd.type },
        })
        .where(eq(simCommands.id, cmd.id));
    } catch (err) {
      await db
        .update(simCommands)
        .set({
          status: "failed",
          processedAt: new Date(),
          errorMessage: err instanceof Error ? err.message : String(err),
        })
        .where(eq(simCommands.id, cmd.id));
    }
  }

  return pending.length;
}

/** Phase 3: assumptions, NPC presidential signature, occasional NPC bill initiation. */
async function processExecutiveMaintenance() {
  await ensureDefaultPortfolios(db);
  const assumptions = await applyDuePresidentialAssumptions(db);
  const institutionalResolved = await resolveDueInstitutionalVotes(db);
  const { resolveDueConstitutionalVotes } = await import(
    "@lorsain/db/services/constitution"
  );
  const constitutional = await resolveDueConstitutionalVotes(db);
  void constitutional;

  const awaiting = await db
    .select({ id: bills.id })
    .from(bills)
    .where(eq(bills.status, "passed_assembly"))
    .limit(5);
  let signed = 0;
  for (const bill of awaiting) {
    const r = await npcPresidentialDecision(db, bill.id);
    if (r.ok) signed += 1;
  }

  // Autonomous NPC legislative initiation — at most one per poll when tick advanced recently
  // pickNpcLegislativeInitiator already excludes reserve NPCs
  let npcBills = 0;
  const chance = Number(process.env.NPC_BILL_INITIATION_CHANCE ?? "0.08");
  if (Math.random() < chance) {
    const initiator = await pickNpcLegislativeInitiator(db);
    if (initiator) {
      const r = await npcIntroducePriorityBill(db, {
        politicianId: initiator,
      });
      if (r.ok) npcBills = 1;
    }
  }

  return {
    assumptions: assumptions.ok ? assumptions.applied.length : 0,
    institutionalResolved,
    signed,
    npcBills,
  };
}

/** Phase 5A: inactivity notice (7d) and retire (30d) from WORLD_CONFIG.population. */
async function processPopulationInactivity() {
  const notices = await processInactivityNotices(db);
  const retirements = await processInactivityRetirements(db);
  return { noticed: notices.noticed, markedInactive: notices.markedInactive, retired: retirements.retired };
}

async function touchWorkerHeartbeat(extra: Record<string, unknown> = {}) {
  try {
    // Locked merge so concurrent admin UX settings (portrait mode, relocation penalty,
    // registration mode) are not clobbered by a stale read-modify-write.
    await updateWorldMetadata(db, (meta) => ({
      ...meta,
      ...extra,
      workerHeartbeatAt: new Date().toISOString(),
      workerHeartbeatId: WORKER_ID,
    }));
  } catch {
    /* non-fatal */
  }
}

async function processLoop() {
  if (loopRunning) {
    console.warn("[sim-worker] overlapping poll skipped");
    return;
  }
  if (Date.now() < nextAttemptAt) {
    return;
  }
  loopRunning = true;
  try {
    const ready = await checkWorldInitialized();
    if (!ready.ready) {
      noteWait(ready.reason ?? "not_ready");
      return;
    }

    // Pause / awaiting-launch gate: players may still act via web; worker must not
    // advance time, resolve competitive politics, or run NPC progression.
    const pauseRows = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
    const pauseMeta = readMeta(pauseRows[0]?.metadata);
    await touchWorkerHeartbeat();
    if (!(pauseMeta as { officialStartedAt?: string }).officialStartedAt) {
      noteWait("awaiting_launch");
      return;
    }
    if ((pauseMeta as { paused?: boolean }).paused === true) {
      noteWait("world_paused");
      return;
    }

    noteReady();

    const pendingCount = await processPendingCommands();
    await refreshElectionStatuses();
    const electionsResolved = await processDueElections();
    const legislativeResolved = await resolveDueLegislativeVotes(db);
    const { processDuePartyContests } = await import(
      "@lorsain/db/services/nomination-rules-authoritative"
    );
    const contests = await processDuePartyContests(db);
    const exec = await processExecutiveMaintenance();
    const population = await processPopulationInactivity();
    const ticks = await catchUpMissedTicks();
    console.log(
      `[sim-worker] poll commands=${pendingCount} elections=${electionsResolved} legislativeVotes=${legislativeResolved} ` +
        `partyContests=${contests.leadership}+${contests.nominations} ` +
        `presAssumptions=${exec.assumptions} instVotes=${exec.institutionalResolved} npcSign=${exec.signed} npcBills=${exec.npcBills} ` +
        `inactivityNotice=${population.noticed} inactivityRetire=${population.retired} ` +
        `processingAdvanced=${ticks.processing} monthsAdvanced=${ticks.months} ` +
        `cadence=${processingIntervalHours()}h_processing/${processingTicksPerMonth()}_ticks_per_month`,
    );
  } catch (err) {
    if (isMissingSchemaError(err)) {
      noteWait("schema_missing");
      return;
    }
    if (isTransientDbError(err)) {
      noteWait("db_unavailable");
      return;
    }
    console.error("[sim-worker] poll failed", err);
  } finally {
    loopRunning = false;
  }
}

console.log(
  `[sim-worker] starting worker=${WORKER_ID} poll=${POLL_INTERVAL_MS}ms ` +
    `processing=${processingIntervalHours()}h monthEvery=${processingTicksPerMonth()}ticks ` +
    `prod=${isProd} manualTicks=${ALLOW_MANUAL_TICKS} ` +
    `inactivityNoticeDays=${WORLD_CONFIG.population.inactivityNoticeRealDays} ` +
    `inactivityRetireDays=${WORLD_CONFIG.population.inactivityRetirementRealDays}`,
);

async function runSafePoll() {
  try {
    await processLoop();
  } catch (err) {
    // Top-level safety net — never crash the process for schema/init races.
    if (isMissingSchemaError(err)) {
      noteWait("schema_missing");
      return;
    }
    if (isTransientDbError(err)) {
      noteWait("db_unavailable");
      return;
    }
    console.error("[sim-worker] unexpected poll error (continuing)", err);
  }
}

await runSafePoll();
setInterval(() => {
  void runSafePoll();
}, POLL_INTERVAL_MS);

process.on("SIGINT", () => {
  console.log("[sim-worker] shutdown");
  process.exit(0);
});
process.on("unhandledRejection", (err) => {
  console.error("[sim-worker] unhandledRejection (continuing)", err);
});
