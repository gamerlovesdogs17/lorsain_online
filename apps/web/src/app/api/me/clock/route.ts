import { NextResponse } from "next/server";
import { and, eq } from "@lorsain/db/drizzle";
import { politicianActionAllowances, worldState } from "@lorsain/db/schema";
import { formatGameDate } from "@lorsain/sim-core";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { getCurrentAccount } from "@/lib/auth-session";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { ensureActionAllowance } from "@/lib/elections";
import { readWorldMeta } from "@/lib/live-world";

export async function GET() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const [ws] = await db.select().from(worldState).limit(1);
  const meta = readWorldMeta(ws?.metadata);
  const paused = meta.paused === true;
  const nextTickDueAt = typeof meta.nextTickDueAt === "string" ? meta.nextTickDueAt : null;
  const gameDate = ws?.gameDate ?? null;
  const tickIndex = ws?.tickIndex ?? 0;

  const me = await getOwnedPolitician(account.id);
  let actions: { remaining: number; granted: number; spent: number; tickIndex: number } | null =
    null;
  if (me) {
    const allowance = await ensureActionAllowance(me.id);
    actions = {
      remaining: Math.max(0, allowance.granted - allowance.spent),
      granted: allowance.granted,
      spent: allowance.spent,
      tickIndex: allowance.tickIndex,
    };
  }

  return NextResponse.json({
    serverNow: new Date().toISOString(),
    gameDate,
    gameDateLabel: gameDate ? formatGameDate(gameDate) : null,
    tickIndex,
    paused,
    pauseReason: meta.pauseReason ?? null,
    officialStartedAt: meta.officialStartedAt ?? null,
    nextTickDueAt: paused ? null : nextTickDueAt,
    actions,
    actionsPerTick: WORLD_CONFIG.actions.standardActionsPerTick,
    reconcileAfterMs: 60_000,
  });
}
