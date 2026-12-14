/**
 * In-process campaign action runner for load tests.
 * Mirrors apps/web/src/lib/elections.ts runCampaignAction using createDb
 * (avoids Next.js @/ path alias when running under tsx).
 */
import { and, eq, isNull, sql } from "../../packages/db/src/drizzle";
import { createDb, type Database } from "../../packages/db/src/index";
import {
  campaignActionLog,
  candidacies,
  electionElectorates,
  electionWindows,
  politicianActionAllowances,
  worldState,
} from "../../packages/db/src/schema/index";
import {
  applyCampaignEffect,
  standardActionsPerTick,
  type CampaignActionType,
  type ElectorateState,
} from "../../packages/sim-core/src/index";
import { WORLD_CONFIG } from "../../packages/content/src/world-config";

let cached: Database | null = null;

export function getHarnessDb(): Database {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (!cached) cached = createDb(url);
  return cached;
}

function deriveStatus(windows: typeof electionWindows.$inferSelect, now = new Date()): string {
  const t = now.getTime();
  if (t < windows.filingOpensAt.getTime()) return "upcoming";
  if (t < windows.filingClosesAt.getTime()) return "filing";
  if (t < windows.campaignClosesAt.getTime()) return "campaign";
  if (t < windows.votingClosesAt.getTime()) return "voting";
  return "awaiting_count";
}

/** Same semantics as apps/web/src/lib/elections.ts runCampaignAction. */
export async function runCampaignAction(opts: {
  electionId: string;
  politicianId: string;
  action: CampaignActionType;
  idempotencyKey: string;
}) {
  const db = getHarnessDb();

  const priorKey = await db
    .select({ id: campaignActionLog.id })
    .from(campaignActionLog)
    .where(eq(campaignActionLog.idempotencyKey, opts.idempotencyKey))
    .limit(1);
  if (priorKey[0]) {
    return { ok: true as const, remainingActions: undefined, duplicate: true as const };
  }

  const win = await db
    .select()
    .from(electionWindows)
    .where(eq(electionWindows.electionId, opts.electionId))
    .limit(1);
  if (!win[0] || deriveStatus(win[0]) !== "campaign") {
    return { ok: false as const, error: "Not in campaign window" };
  }

  const cand = await db
    .select()
    .from(candidacies)
    .where(
      and(
        eq(candidacies.electionId, opts.electionId),
        eq(candidacies.politicianId, opts.politicianId),
        isNull(candidacies.withdrewAt),
      ),
    )
    .limit(1);
  if (!cand[0]) return { ok: false as const, error: "Not a candidate" };

  const priorSameType = await db
    .select()
    .from(campaignActionLog)
    .where(
      and(
        eq(campaignActionLog.electionId, opts.electionId),
        eq(campaignActionLog.politicianId, opts.politicianId),
        eq(campaignActionLog.actionType, opts.action),
      ),
    );

  const { campaignActionCost } = await import("@lorsain/sim-core");
  const cost = campaignActionCost(opts.action);

  try {
    const remaining = await db.transaction(async (tx) => {
      const ws = await tx.select().from(worldState).limit(1);
      const tick = ws[0]?.tickIndex ?? 0;

      try {
        await tx.insert(campaignActionLog).values({
          electionId: opts.electionId,
          politicianId: opts.politicianId,
          actionType: opts.action,
          cost,
          tickIndex: tick,
          idempotencyKey: opts.idempotencyKey,
          payload: {},
        });
      } catch {
        return { duplicate: true as const, remaining: undefined as number | undefined };
      }

      // Allowance must already exist (created outside txn). Creating it here via an
      // outer connection under load deadlocks the postgres-js pool.
      let allowance = await tx
        .select()
        .from(politicianActionAllowances)
        .where(
          and(
            eq(politicianActionAllowances.politicianId, opts.politicianId),
            eq(politicianActionAllowances.tickIndex, tick),
          ),
        )
        .limit(1);
      if (!allowance[0]) {
        await tx.insert(politicianActionAllowances).values({
          politicianId: opts.politicianId,
          tickIndex: tick,
          granted: standardActionsPerTick(),
          spent: 0,
        });
        allowance = await tx
          .select()
          .from(politicianActionAllowances)
          .where(
            and(
              eq(politicianActionAllowances.politicianId, opts.politicianId),
              eq(politicianActionAllowances.tickIndex, tick),
            ),
          )
          .limit(1);
      }
      if (!allowance[0]) throw new Error("missing allowance");

      const spentRows = await tx
        .update(politicianActionAllowances)
        .set({
          spent: sql`${politicianActionAllowances.spent} + ${cost}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(politicianActionAllowances.id, allowance[0].id),
            sql`${politicianActionAllowances.spent} + ${cost} <= ${politicianActionAllowances.granted}`,
          ),
        )
        .returning({
          spent: politicianActionAllowances.spent,
          granted: politicianActionAllowances.granted,
        });
      if (!spentRows[0]) {
        throw new Error("no_actions");
      }

      const elec = await tx
        .select()
        .from(electionElectorates)
        .where(eq(electionElectorates.electionId, opts.electionId))
        .limit(1);
      if (elec[0]) {
        const state = elec[0].hiddenState as ElectorateState;
        const next = applyCampaignEffect(
          {
            support: state.support ?? {},
            salience: state.salience ?? 0.55,
            seed: state.seed ?? 1,
          },
          opts.politicianId,
          opts.action,
          priorSameType.length,
        );
        await tx
          .update(electionElectorates)
          .set({ hiddenState: next, updatedAt: new Date() })
          .where(eq(electionElectorates.electionId, opts.electionId));
      }

      return {
        duplicate: false as const,
        remaining: spentRows[0].granted - spentRows[0].spent,
      };
    });

    if (remaining.duplicate) {
      return { ok: true as const, remainingActions: remaining.remaining, duplicate: true as const };
    }
    return { ok: true as const, remainingActions: remaining.remaining };
  } catch (err) {
    if (err instanceof Error && err.message === "no_actions") {
      return { ok: false as const, error: "No actions remaining this tick" };
    }
    return { ok: true as const, remainingActions: undefined, duplicate: true as const };
  }
}
