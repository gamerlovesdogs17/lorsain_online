import { eq } from "drizzle-orm";
import type { Database } from "../index";
import { worldState } from "../schema";

export type MonthlyPoliticalSteps = {
  polls: boolean;
  salience: boolean;
  npc: boolean;
  platforms: boolean;
};

export type MonthlyPoliticalLedgerEntry = {
  tickIndex: number;
  gameDate: string;
  steps: MonthlyPoliticalSteps;
  completedAt?: string;
  lastError?: string | null;
};

type WorldMeta = Record<string, unknown> & {
  officialStartedAt?: string;
  paused?: boolean;
  pendingMonthlyPoliticalTick?: number;
  pendingMonthlyPoliticalGameDate?: string;
  monthlyPoliticalLedger?: Record<string, MonthlyPoliticalLedgerEntry>;
};

/** Political progression only after official launch and while not paused. */
export function politicalCalendarActive(metadata: unknown): boolean {
  const meta = (metadata && typeof metadata === "object" ? metadata : {}) as WorldMeta;
  if (!meta.officialStartedAt) return false;
  if (meta.paused === true) return false;
  return true;
}

function readMeta(raw: unknown): WorldMeta {
  if (raw && typeof raw === "object") return { ...(raw as WorldMeta) };
  return {};
}

function emptySteps(): MonthlyPoliticalSteps {
  return { polls: false, salience: false, npc: false, platforms: false };
}

export async function markMonthlyPoliticalPending(
  db: Database,
  tickIndex: number,
  gameDate: string,
) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return;
  const meta = readMeta(ws.metadata);
  if (meta.pendingMonthlyPoliticalTick != null && meta.pendingMonthlyPoliticalTick !== tickIndex) {
    // Never overwrite an older incomplete month
    return;
  }
  const ledger = { ...(meta.monthlyPoliticalLedger ?? {}) };
  const key = String(tickIndex);
  if (!ledger[key]) {
    ledger[key] = { tickIndex, gameDate, steps: emptySteps() };
  }
  meta.pendingMonthlyPoliticalTick = tickIndex;
  meta.pendingMonthlyPoliticalGameDate = gameDate;
  meta.monthlyPoliticalLedger = ledger;
  await db
    .update(worldState)
    .set({ metadata: meta })
    .where(eq(worldState.id, ws.id));
}

export async function recordMonthlyPoliticalStep(
  db: Database,
  tickIndex: number,
  step: keyof MonthlyPoliticalSteps,
) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { complete: false };
  const meta = readMeta(ws.metadata);
  const ledger = { ...(meta.monthlyPoliticalLedger ?? {}) };
  const key = String(tickIndex);
  const entry = ledger[key] ?? {
    tickIndex,
    gameDate: meta.pendingMonthlyPoliticalGameDate ?? ws.gameDate,
    steps: emptySteps(),
  };
  entry.steps = { ...entry.steps, [step]: true };
  entry.lastError = null;
  const done =
    entry.steps.polls && entry.steps.salience && entry.steps.npc && entry.steps.platforms;
  if (done) {
    entry.completedAt = new Date().toISOString();
    if (meta.pendingMonthlyPoliticalTick === tickIndex) {
      delete meta.pendingMonthlyPoliticalTick;
      delete meta.pendingMonthlyPoliticalGameDate;
    }
  }
  ledger[key] = entry;
  const keys = Object.keys(ledger)
    .map(Number)
    .sort((a, b) => a - b);
  while (keys.length > 36) {
    const drop = keys.shift();
    if (drop != null) delete ledger[String(drop)];
  }
  meta.monthlyPoliticalLedger = ledger;
  await db.update(worldState).set({ metadata: meta }).where(eq(worldState.id, ws.id));
  return { complete: done, steps: entry.steps };
}

async function recordMonthlyPoliticalError(db: Database, tickIndex: number, message: string) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return;
  const meta = readMeta(ws.metadata);
  const ledger = { ...(meta.monthlyPoliticalLedger ?? {}) };
  const key = String(tickIndex);
  const entry = ledger[key] ?? {
    tickIndex,
    gameDate: meta.pendingMonthlyPoliticalGameDate ?? ws.gameDate,
    steps: emptySteps(),
  };
  entry.lastError = message.slice(0, 400);
  ledger[key] = entry;
  meta.monthlyPoliticalLedger = ledger;
  await db.update(worldState).set({ metadata: meta }).where(eq(worldState.id, ws.id));
}

/**
 * Run (or recover) polls / salience / NPC / platforms for a tick.
 * Marks a step complete only after that step succeeds. Failures leave pending work.
 */
export async function processMonthlyPoliticalSystems(
  db: Database,
  opts?: { tickIndex?: number; gameDate?: string },
) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { ok: false as const, reason: "no_world" as const };
  if (!politicalCalendarActive(ws.metadata)) {
    return { ok: true as const, skipped: "calendar_inactive" as const };
  }

  const meta = readMeta(ws.metadata);
  const tickIndex = opts?.tickIndex ?? meta.pendingMonthlyPoliticalTick ?? ws.tickIndex;
  const gameDate =
    opts?.gameDate ?? meta.pendingMonthlyPoliticalGameDate ?? ws.gameDate;

  await markMonthlyPoliticalPending(db, tickIndex, gameDate);
  const [fresh] = await db.select().from(worldState).limit(1);
  const entry =
    readMeta(fresh?.metadata).monthlyPoliticalLedger?.[String(tickIndex)] ??
    ({ tickIndex, gameDate, steps: emptySteps() } satisfies MonthlyPoliticalLedgerEntry);

  const results: Record<string, unknown> = {};

  try {
    if (!entry.steps.platforms) {
      const { ensureCanonicalPartyPlatforms } = await import("./party-platform-authoritative");
      results.platforms = await ensureCanonicalPartyPlatforms(db);
      await recordMonthlyPoliticalStep(db, tickIndex, "platforms");
      entry.steps.platforms = true;
    }

    if (!entry.steps.polls) {
      const { ensureMonthlyPolls } = await import("./polling-authoritative");
      results.polls = await ensureMonthlyPolls(db);
      await recordMonthlyPoliticalStep(db, tickIndex, "polls");
      entry.steps.polls = true;
    }

    if (!entry.steps.salience) {
      const { advanceIssueSalienceFromStats } = await import("./opinion-authoritative");
      results.salience = await advanceIssueSalienceFromStats(db);
      await recordMonthlyPoliticalStep(db, tickIndex, "salience");
      entry.steps.salience = true;
    }

    if (!entry.steps.npc) {
      const { runMonthlyNpcAgentPass } = await import("./npc-agents-authoritative");
      results.npc = await runMonthlyNpcAgentPass(db);
      await recordMonthlyPoliticalStep(db, tickIndex, "npc");
      entry.steps.npc = true;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await recordMonthlyPoliticalError(db, tickIndex, message);
    return { ok: false as const, reason: "step_failed" as const, error: message, tickIndex, results };
  }

  // Clear pending if everything already done
  const [after] = await db.select().from(worldState).limit(1);
  const afterMeta = readMeta(after?.metadata);
  const afterEntry = afterMeta.monthlyPoliticalLedger?.[String(tickIndex)];
  if (
    afterEntry?.steps.polls &&
    afterEntry.steps.salience &&
    afterEntry.steps.npc &&
    afterEntry.steps.platforms &&
    afterMeta.pendingMonthlyPoliticalTick === tickIndex
  ) {
    await recordMonthlyPoliticalStep(db, tickIndex, "npc");
  }

  return { ok: true as const, tickIndex, gameDate, results };
}

/** Complete any interrupted monthly political write before further ticks. */
export async function recoverPendingMonthlyPolitical(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { recovered: false as const };
  const meta = readMeta(ws.metadata);
  const pendingTick = meta.pendingMonthlyPoliticalTick;
  const pendingDate = meta.pendingMonthlyPoliticalGameDate;
  if (pendingTick == null || !pendingDate) return { recovered: false as const };
  if (!politicalCalendarActive(ws.metadata)) {
    return { recovered: false as const, reason: "calendar_inactive" as const };
  }
  const result = await processMonthlyPoliticalSystems(db, {
    tickIndex: Number(pendingTick),
    gameDate: String(pendingDate),
  });
  if (!result.ok) {
    return {
      recovered: false as const,
      reason: "step_failed" as const,
      error: "error" in result ? result.error : undefined,
      tickIndex: Number(pendingTick),
    };
  }
  return { recovered: true as const, tickIndex: Number(pendingTick) };
}

export async function assertNoPendingMonthlyPolitical(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return true;
  const meta = readMeta(ws.metadata);
  return meta.pendingMonthlyPoliticalTick == null;
}
