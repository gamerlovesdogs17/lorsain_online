/**
 * Authoritative unelected / organizing political actions.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import {
  DEFAULT_POLITICAL_STANDING,
  INTERACTION_DELTAS,
  applyStandingDelta,
  organizingActionById,
  standardActionsPerTick,
  standingRecognitionScore,
  type OrganizingActionId,
  type PoliticalStanding,
} from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  accountOwnership,
  auditLog,
  npcAgentDecisionLog,
  partyMemberships,
  politicianActionAllowances,
  politicianPoliticalStanding,
  politicians,
  worldState,
} from "../schema";
import { bumpNpcRelationship } from "./npc-agents-authoritative";
import { assertNotPausedForCompetitiveAction } from "./pause-action-gate";

function rowToStanding(row: {
  publicRecognition: string;
  constituencyFamiliarity: string;
  partyInfluence: string;
}): PoliticalStanding {
  return {
    publicRecognition: Number(row.publicRecognition),
    constituencyFamiliarity: Number(row.constituencyFamiliarity),
    partyInfluence: Number(row.partyInfluence),
  };
}

async function spendAp(db: Database, politicianId: string, tick: number, cost: number) {
  const [row] = await db
    .select()
    .from(politicianActionAllowances)
    .where(
      and(
        eq(politicianActionAllowances.politicianId, politicianId),
        eq(politicianActionAllowances.tickIndex, tick),
      ),
    )
    .limit(1);
  if (!row) {
    const granted = standardActionsPerTick();
    const [created] = await db
      .insert(politicianActionAllowances)
      .values({ politicianId, tickIndex: tick, granted, spent: cost })
      .onConflictDoNothing()
      .returning();
    if (created) return { ok: true as const, remaining: created.granted - created.spent };
    return { ok: false as const, error: "Could not allocate political actions" };
  }
  if (row.spent + cost > row.granted) {
    return { ok: false as const, error: "No political actions remaining this month" };
  }
  const [upd] = await db
    .update(politicianActionAllowances)
    .set({ spent: sql`${politicianActionAllowances.spent} + ${cost}` })
    .where(
      and(
        eq(politicianActionAllowances.id, row.id),
        sql`${politicianActionAllowances.spent} + ${cost} <= ${politicianActionAllowances.granted}`,
      ),
    )
    .returning();
  if (!upd) return { ok: false as const, error: "No political actions remaining this month" };
  return { ok: true as const, remaining: upd.granted - upd.spent };
}

export async function getPoliticalStanding(
  db: Database,
  politicianId: string,
): Promise<PoliticalStanding> {
  const [row] = await db
    .select()
    .from(politicianPoliticalStanding)
    .where(eq(politicianPoliticalStanding.politicianId, politicianId))
    .limit(1);
  if (!row) return { ...DEFAULT_POLITICAL_STANDING };
  return rowToStanding(row);
}

async function countActionsThisTick(
  db: Database,
  politicianId: string,
  actionId: string,
  tick: number,
): Promise<number> {
  const [row] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(npcAgentDecisionLog)
    .where(
      and(
        eq(npcAgentDecisionLog.politicianId, politicianId),
        eq(npcAgentDecisionLog.decisionType, "organizing_action"),
        eq(npcAgentDecisionLog.subjectRef, actionId),
        eq(npcAgentDecisionLog.tickIndex, tick),
      ),
    );
  return Number(row?.c ?? 0);
}

export async function performOrganizingAction(
  db: Database,
  opts: {
    accountId: string;
    politicianId: string;
    actionId: OrganizingActionId;
    allyPoliticianId?: string | null;
  },
) {
  const action = organizingActionById(opts.actionId);
  if (!action) return { ok: false as const, error: "Unknown organizing action" };

  const pause = await assertNotPausedForCompetitiveAction(db, "political_organizing");
  if (!pause.ok) return { ok: false as const, error: pause.error };

  const [owned] = await db
    .select({ id: accountOwnership.id })
    .from(accountOwnership)
    .where(
      and(
        eq(accountOwnership.accountId, opts.accountId),
        eq(accountOwnership.politicianId, opts.politicianId),
        isNull(accountOwnership.releasedAt),
      ),
    )
    .limit(1);
  if (!owned) return { ok: false as const, error: "You do not control that politician" };

  const [pol] = await db
    .select({ activityStatus: politicians.activityStatus })
    .from(politicians)
    .where(eq(politicians.id, opts.politicianId))
    .limit(1);
  if (!pol || pol.activityStatus !== "active") {
    return { ok: false as const, error: "Politician is not active" };
  }

  if (action.requiresParty) {
    const [mem] = await db
      .select({ id: partyMemberships.id })
      .from(partyMemberships)
      .where(
        and(eq(partyMemberships.politicianId, opts.politicianId), isNull(partyMemberships.leftAt)),
      )
      .limit(1);
    if (!mem) return { ok: false as const, error: "Join a party before organising with them" };
  }

  let allyId: string | null = null;
  if (action.requiresAllyTarget) {
    allyId = opts.allyPoliticianId ?? null;
    if (!allyId) return { ok: false as const, error: "Choose an ally to support" };
    if (allyId === opts.politicianId) {
      return { ok: false as const, error: "Cannot target yourself" };
    }
    const [ally] = await db
      .select({ id: politicians.id, activityStatus: politicians.activityStatus })
      .from(politicians)
      .where(eq(politicians.id, allyId))
      .limit(1);
    if (!ally || ally.activityStatus !== "active") {
      return { ok: false as const, error: "Ally is not an active politician" };
    }
  }

  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { ok: false as const, error: "World not initialized" };
  const tick = Number(ws.tickIndex);

  const prior = await countActionsThisTick(db, opts.politicianId, action.id, tick);
  if (prior >= action.maxPerTick) {
    return { ok: false as const, error: "Monthly limit reached for this activity" };
  }

  const spend = await spendAp(db, opts.politicianId, tick, action.apCost);
  if (!spend.ok) return { ok: false as const, error: spend.error };

  const current = await getPoliticalStanding(db, opts.politicianId);
  const next = applyStandingDelta(current, action.deltas);

  await db
    .insert(politicianPoliticalStanding)
    .values({
      politicianId: opts.politicianId,
      publicRecognition: String(next.publicRecognition),
      constituencyFamiliarity: String(next.constituencyFamiliarity),
      partyInfluence: String(next.partyInfluence),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: politicianPoliticalStanding.politicianId,
      set: {
        publicRecognition: String(next.publicRecognition),
        constituencyFamiliarity: String(next.constituencyFamiliarity),
        partyInfluence: String(next.partyInfluence),
        updatedAt: new Date(),
      },
    });

  if (allyId && action.allyAffinityDelta) {
    const d = INTERACTION_DELTAS.legislative_coop;
    await bumpNpcRelationship(
      db,
      opts.politicianId,
      allyId,
      action.allyAffinityDelta,
      d.trust * 0.5,
    );
    await bumpNpcRelationship(
      db,
      allyId,
      opts.politicianId,
      action.allyAffinityDelta * 0.75,
      d.trust * 0.4,
    );
  }

  await db.insert(npcAgentDecisionLog).values({
    politicianId: opts.politicianId,
    decisionType: "organizing_action",
    subjectRef: action.id,
    choice: allyId ? `ok:${allyId}` : "ok",
    gameDate: ws.gameDate,
    tickIndex: tick,
  });

  await db.insert(auditLog).values({
    eventType: "political.organizing",
    actorAccountId: opts.accountId,
    targetEntity: "politician",
    targetId: opts.politicianId,
    payload: {
      actionId: action.id,
      allyPoliticianId: allyId,
      standing: next,
      recognitionScore: standingRecognitionScore(next),
      remainingActions: spend.remaining,
    },
  });

  return {
    ok: true as const,
    actionId: action.id,
    standing: next,
    recognitionScore: standingRecognitionScore(next),
    remainingActions: spend.remaining,
  };
}
