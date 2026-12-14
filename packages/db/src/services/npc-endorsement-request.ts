/**
 * Authoritative NPC response to a human endorsement request (Phase 9E).
 * Integrity: pause gate, action cost, cooldowns, no statement attribution,
 * no relationship damage when autonomy is off.
 */
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import {
  autonomyAllows,
  evaluateNpcEndorsementRequest,
  INTERACTION_DELTAS,
  npcAutonomyFromWorldMeta,
  standardActionsPerTick,
} from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  accountOwnership,
  auditLog,
  npcAgentDecisionLog,
  npcAgentProfiles,
  npcAgentRelationships,
  partyMemberships,
  politicalEndorsements,
  politicianActionAllowances,
  politicians,
  worldState,
} from "../schema";
import { bumpNpcRelationship, recordNpcMemory } from "./npc-agents-authoritative";
import {
  compareResolvedIdeologyCompatibility,
  resolvePoliticianIdeology,
} from "./ideology-resolution";
import { assertNotPausedForCompetitiveAction } from "./pause-action-gate";

const REFUSAL_COOLDOWN_TICKS = 2;
const ACTION_COST = 1;

export type EndorsementContext = "general" | "election" | "leadership" | "legislative";

async function spendPoliticalAction(
  db: Database,
  politicianId: string,
  tickIndex: number,
): Promise<{ ok: true; remaining: number } | { ok: false; error: string }> {
  const [row] = await db
    .select()
    .from(politicianActionAllowances)
    .where(
      and(
        eq(politicianActionAllowances.politicianId, politicianId),
        eq(politicianActionAllowances.tickIndex, tickIndex),
      ),
    )
    .limit(1);

  if (!row) {
    const granted = standardActionsPerTick();
    const [created] = await db
      .insert(politicianActionAllowances)
      .values({ politicianId, tickIndex, granted, spent: ACTION_COST })
      .onConflictDoNothing()
      .returning();
    if (created) {
      return { ok: true, remaining: Math.max(0, created.granted - created.spent) };
    }
    // Race: re-read
    const [again] = await db
      .select()
      .from(politicianActionAllowances)
      .where(
        and(
          eq(politicianActionAllowances.politicianId, politicianId),
          eq(politicianActionAllowances.tickIndex, tickIndex),
        ),
      )
      .limit(1);
    if (!again) return { ok: false, error: "Could not allocate political actions" };
    if (again.spent + ACTION_COST > again.granted) {
      return { ok: false, error: "No political actions remaining this month" };
    }
    const [upd] = await db
      .update(politicianActionAllowances)
      .set({ spent: sql`${politicianActionAllowances.spent} + ${ACTION_COST}` })
      .where(
        and(
          eq(politicianActionAllowances.id, again.id),
          sql`${politicianActionAllowances.spent} + ${ACTION_COST} <= ${politicianActionAllowances.granted}`,
        ),
      )
      .returning();
    if (!upd) return { ok: false, error: "No political actions remaining this month" };
    return { ok: true, remaining: Math.max(0, upd.granted - upd.spent) };
  }

  if (row.spent + ACTION_COST > row.granted) {
    return { ok: false, error: "No political actions remaining this month" };
  }
  const [upd] = await db
    .update(politicianActionAllowances)
    .set({ spent: sql`${politicianActionAllowances.spent} + ${ACTION_COST}` })
    .where(
      and(
        eq(politicianActionAllowances.id, row.id),
        sql`${politicianActionAllowances.spent} + ${ACTION_COST} <= ${politicianActionAllowances.granted}`,
      ),
    )
    .returning();
  if (!upd) return { ok: false, error: "No political actions remaining this month" };
  return { ok: true, remaining: Math.max(0, upd.granted - upd.spent) };
}

export async function requestNpcEndorsement(
  db: Database,
  opts: {
    humanPoliticianId: string;
    npcPoliticianId: string;
    accountId: string;
    /** Ignored for attribution — never published as the NPC's words. */
    statement?: string | null;
    context?: EndorsementContext;
    electionId?: string | null;
  },
) {
  if (opts.humanPoliticianId === opts.npcPoliticianId) {
    return { ok: false as const, error: "Cannot request from yourself" };
  }

  const pauseGate = await assertNotPausedForCompetitiveAction(db, "request_endorsement");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };

  const context: EndorsementContext = opts.context ?? "general";
  if (context !== "general" && context !== "election" && context !== "leadership" && context !== "legislative") {
    return { ok: false as const, error: "Invalid endorsement context" };
  }

  // Server-side ownership — never trust route-only checks
  const [owned] = await db
    .select({ id: accountOwnership.id })
    .from(accountOwnership)
    .where(
      and(
        eq(accountOwnership.accountId, opts.accountId),
        eq(accountOwnership.politicianId, opts.humanPoliticianId),
        isNull(accountOwnership.releasedAt),
      ),
    )
    .limit(1);
  if (!owned) {
    return { ok: false as const, error: "You do not control that politician" };
  }

  const [human] = await db
    .select({ id: politicians.id, isNpc: politicians.isNpc })
    .from(politicians)
    .where(eq(politicians.id, opts.humanPoliticianId))
    .limit(1);
  if (!human || human.isNpc) {
    return { ok: false as const, error: "Requester must be a human-controlled politician" };
  }

  const [npc] = await db
    .select({
      id: politicians.id,
      isNpc: politicians.isNpc,
      activityStatus: politicians.activityStatus,
    })
    .from(politicians)
    .where(eq(politicians.id, opts.npcPoliticianId))
    .limit(1);
  if (!npc?.isNpc) return { ok: false as const, error: "Target is not an NPC politician" };
  if (npc.activityStatus !== "active") {
    return { ok: false as const, error: "Politician is not active" };
  }

  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { ok: false as const, error: "World not initialized" };
  const tick = Number(ws.tickIndex);
  const gameDate = ws.gameDate;
  const autonomy = npcAutonomyFromWorldMeta(ws.metadata);

  // Existing endorsement of this context (or general)
  const existing = await db
    .select({ id: politicalEndorsements.id, context: politicalEndorsements.context })
    .from(politicalEndorsements)
    .where(
      and(
        eq(politicalEndorsements.fromPoliticianId, opts.npcPoliticianId),
        eq(politicalEndorsements.toPoliticianId, opts.humanPoliticianId),
        isNull(politicalEndorsements.withdrawnAt),
      ),
    )
    .limit(5);
  if (existing.some((e) => e.context === context || e.context === "general")) {
    return { ok: false as const, error: "Already endorsed by this politician" };
  }

  // Cooldown after prior refusal
  const [priorRefuse] = await db
    .select({
      tickIndex: npcAgentDecisionLog.tickIndex,
      choice: npcAgentDecisionLog.choice,
    })
    .from(npcAgentDecisionLog)
    .where(
      and(
        eq(npcAgentDecisionLog.politicianId, opts.npcPoliticianId),
        eq(npcAgentDecisionLog.decisionType, "endorsement_request"),
        eq(npcAgentDecisionLog.subjectRef, opts.humanPoliticianId),
      ),
    )
    .orderBy(desc(npcAgentDecisionLog.createdAt))
    .limit(1);
  if (
    priorRefuse?.choice === "refuse" &&
    tick - Number(priorRefuse.tickIndex) < REFUSAL_COOLDOWN_TICKS
  ) {
    return {
      ok: false as const,
      error: "They recently declined. Try again after more time has passed.",
    };
  }

  // Spend action before decision (prevents free spam)
  const spend = await spendPoliticalAction(db, opts.humanPoliticianId, tick);
  if (!spend.ok) return { ok: false as const, error: spend.error };

  if (!autonomyAllows(autonomy, "relationships")) {
    await db.insert(npcAgentDecisionLog).values({
      politicianId: opts.npcPoliticianId,
      decisionType: "endorsement_request",
      subjectRef: opts.humanPoliticianId,
      choice: "refuse_autonomy_off",
      gameDate,
      tickIndex: tick,
    });
    await db.insert(auditLog).values({
      eventType: "npc.endorsement_request",
      actorAccountId: opts.accountId,
      targetEntity: "politician",
      targetId: opts.npcPoliticianId,
      payload: {
        humanPoliticianId: opts.humanPoliticianId,
        accept: false,
        reason: "autonomy_off",
        context,
        // No relationship mutation
      },
    });
    return {
      ok: true as const,
      accepted: false as const,
      remainingActions: spend.remaining,
      publicReason: "NPC relationship activity is currently disabled.",
    };
  }

  const humanIdeo = await resolvePoliticianIdeology(db, opts.humanPoliticianId);
  const npcIdeo = await resolvePoliticianIdeology(db, opts.npcPoliticianId);
  const compat = compareResolvedIdeologyCompatibility(npcIdeo, humanIdeo);
  // Incomparable → moderate uncertainty, not invented centrism overlap
  const ideologyDistance = compat ? 1 - compat.compatibility : 0.55;

  const [profile] = await db
    .select()
    .from(npcAgentProfiles)
    .where(eq(npcAgentProfiles.politicianId, opts.npcPoliticianId))
    .limit(1);

  const [rel] = await db
    .select()
    .from(npcAgentRelationships)
    .where(
      and(
        eq(npcAgentRelationships.fromPoliticianId, opts.npcPoliticianId),
        eq(npcAgentRelationships.toPoliticianId, opts.humanPoliticianId),
      ),
    )
    .limit(1);

  const humanParty = await db
    .select({ partyId: partyMemberships.partyId })
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.politicianId, opts.humanPoliticianId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);
  const npcParty = await db
    .select({ partyId: partyMemberships.partyId })
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.politicianId, opts.npcPoliticianId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);

  const { getPoliticalStanding } = await import("./political-organizing-authoritative");
  const { standingRecognitionScore } = await import("@lorsain/sim-core");
  const humanStanding = await getPoliticalStanding(db, opts.humanPoliticianId);
  const requesterStanding = standingRecognitionScore(humanStanding);

  const decision = evaluateNpcEndorsementRequest({
    ideologyDistance,
    affinity: rel ? Number(rel.affinity) : 0,
    partyLoyalty: profile ? Number(profile.partyLoyalty) : 0.5,
    sameParty: Boolean(
      humanParty[0]?.partyId && humanParty[0].partyId === npcParty[0]?.partyId,
    ),
    relationshipsAutonomy: true,
    requesterStanding,
  });

  await db.insert(auditLog).values({
    eventType: "npc.endorsement_request",
    actorAccountId: opts.accountId,
    targetEntity: "politician",
    targetId: opts.npcPoliticianId,
    payload: {
      humanPoliticianId: opts.humanPoliticianId,
      accept: decision.accept,
      reason: decision.reason,
      score: decision.score,
      context,
      comparedIssues: compat?.comparedIssues ?? 0,
      compareMode: compat?.mode ?? "none",
      humanIdeoSource: humanIdeo.source,
      npcIdeoSource: npcIdeo.source,
      humanSetIssues: humanIdeo.setIssueCount,
      npcSetAxes: npcIdeo.setAxisCount,
    },
  });

  await recordNpcMemory(db, {
    politicianId: opts.npcPoliticianId,
    kind: "endorsement_request",
    summary: decision.accept
      ? "Agreed to a political endorsement after being approached."
      : "Declined an endorsement request.",
    otherPoliticianId: opts.humanPoliticianId,
    valence: decision.accept ? 0.3 : -0.05,
    gameDate,
  });

  if (!decision.accept) {
    const delta = INTERACTION_DELTAS.legislative_oppose;
    await bumpNpcRelationship(
      db,
      opts.npcPoliticianId,
      opts.humanPoliticianId,
      delta.affinity * 0.3,
      delta.trust * 0.2,
    );
    await db.insert(npcAgentDecisionLog).values({
      politicianId: opts.npcPoliticianId,
      decisionType: "endorsement_request",
      subjectRef: opts.humanPoliticianId,
      choice: "refuse",
      gameDate,
      tickIndex: tick,
    });
    return {
      ok: true as const,
      accepted: false as const,
      remainingActions: spend.remaining,
      publicReason:
        decision.reason === "opposed"
          ? "They remain politically opposed."
          : "They declined for now.",
    };
  }

  // Never attribute player-supplied text to the NPC
  try {
    await db.insert(politicalEndorsements).values({
      fromPoliticianId: opts.npcPoliticianId,
      toPoliticianId: opts.humanPoliticianId,
      context,
      electionId: context === "election" ? opts.electionId ?? null : null,
      statement: null,
    });
  } catch {
    return {
      ok: false as const,
      error: "Endorsement already recorded (concurrent request)",
    };
  }
  const d = INTERACTION_DELTAS.endorsement_given;
  await bumpNpcRelationship(
    db,
    opts.npcPoliticianId,
    opts.humanPoliticianId,
    d.affinity,
    d.trust,
  );
  await db.insert(npcAgentDecisionLog).values({
    politicianId: opts.npcPoliticianId,
    decisionType: "endorsement_request",
    subjectRef: opts.humanPoliticianId,
    choice: "accept",
    gameDate,
    tickIndex: tick,
  });
  await db.insert(auditLog).values({
    eventType: "npc.endorsement",
    actorAccountId: opts.accountId,
    targetEntity: "politician",
    targetId: opts.humanPoliticianId,
    payload: { from: opts.npcPoliticianId, via: "request", context, tick },
  });

  return {
    ok: true as const,
    accepted: true as const,
    remainingActions: spend.remaining,
    publicReason:
      decision.reason === "friendly"
        ? "They agreed — relations already looked cooperative."
        : decision.reason === "loyal_but_wary"
          ? "Party loyalty carried the day despite caution."
          : "They judged your politics close enough to endorse.",
  };
}
