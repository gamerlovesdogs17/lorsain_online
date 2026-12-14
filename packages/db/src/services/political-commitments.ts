/**
 * Persistent political commitments — legislative / leadership / campaign support.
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
  politicalCommitments,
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

export type CommitmentContext = "legislative" | "leadership" | "campaign" | "organizational" | "policy";

const ACTION_COST = 1;
const REFUSAL_COOLDOWN_TICKS = 2;

async function spendAction(db: Database, politicianId: string, tickIndex: number) {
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
    if (created) return { ok: true as const, remaining: created.granted - created.spent };
    return { ok: false as const, error: "Could not allocate political actions" };
  }
  if (row.spent + ACTION_COST > row.granted) {
    return { ok: false as const, error: "No political actions remaining this month" };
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
  if (!upd) return { ok: false as const, error: "No political actions remaining this month" };
  return { ok: true as const, remaining: upd.granted - upd.spent };
}

export async function requestPoliticalCommitment(
  db: Database,
  opts: {
    humanPoliticianId: string;
    npcPoliticianId: string;
    accountId: string;
    context: CommitmentContext;
    subjectRef?: string | null;
    electionId?: string | null;
    billId?: string | null;
  },
) {
  if (opts.humanPoliticianId === opts.npcPoliticianId) {
    return { ok: false as const, error: "Cannot request from yourself" };
  }
  const pause = await assertNotPausedForCompetitiveAction(db, "request_commitment");
  if (!pause.ok) return { ok: false as const, error: pause.error };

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
  if (!owned) return { ok: false as const, error: "You do not control that politician" };

  const [npc] = await db
    .select({ isNpc: politicians.isNpc, activityStatus: politicians.activityStatus })
    .from(politicians)
    .where(eq(politicians.id, opts.npcPoliticianId))
    .limit(1);
  if (!npc?.isNpc || npc.activityStatus !== "active") {
    return { ok: false as const, error: "Target is not an active NPC" };
  }

  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { ok: false as const, error: "World not initialized" };
  const tick = Number(ws.tickIndex);
  const autonomy = npcAutonomyFromWorldMeta(ws.metadata);

  const [existing] = await db
    .select({ id: politicalCommitments.id })
    .from(politicalCommitments)
    .where(
      and(
        eq(politicalCommitments.fromPoliticianId, opts.npcPoliticianId),
        eq(politicalCommitments.toPoliticianId, opts.humanPoliticianId),
        eq(politicalCommitments.context, opts.context),
        isNull(politicalCommitments.withdrawnAt),
      ),
    )
    .limit(1);
  if (existing) return { ok: false as const, error: "Active commitment already exists" };

  const [priorRefuse] = await db
    .select({ tickIndex: npcAgentDecisionLog.tickIndex, choice: npcAgentDecisionLog.choice })
    .from(npcAgentDecisionLog)
    .where(
      and(
        eq(npcAgentDecisionLog.politicianId, opts.npcPoliticianId),
        eq(npcAgentDecisionLog.decisionType, "commitment_request"),
        eq(npcAgentDecisionLog.subjectRef, `${opts.context}:${opts.humanPoliticianId}`),
      ),
    )
    .orderBy(desc(npcAgentDecisionLog.createdAt))
    .limit(1);
  if (
    priorRefuse?.choice === "refuse" &&
    tick - Number(priorRefuse.tickIndex) < REFUSAL_COOLDOWN_TICKS
  ) {
    return { ok: false as const, error: "They recently declined this kind of request." };
  }

  const spend = await spendAction(db, opts.humanPoliticianId, tick);
  if (!spend.ok) return { ok: false as const, error: spend.error };

  if (!autonomyAllows(autonomy, "relationships")) {
    await db.insert(npcAgentDecisionLog).values({
      politicianId: opts.npcPoliticianId,
      decisionType: "commitment_request",
      subjectRef: `${opts.context}:${opts.humanPoliticianId}`,
      choice: "refuse_autonomy_off",
      gameDate: ws.gameDate,
      tickIndex: tick,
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
      and(eq(partyMemberships.politicianId, opts.humanPoliticianId), isNull(partyMemberships.leftAt)),
    )
    .limit(1);
  const npcParty = await db
    .select({ partyId: partyMemberships.partyId })
    .from(partyMemberships)
    .where(
      and(eq(partyMemberships.politicianId, opts.npcPoliticianId), isNull(partyMemberships.leftAt)),
    )
    .limit(1);

  const decision = evaluateNpcEndorsementRequest({
    ideologyDistance,
    affinity: rel ? Number(rel.affinity) : 0,
    partyLoyalty: profile ? Number(profile.partyLoyalty) : 0.5,
    sameParty: Boolean(
      humanParty[0]?.partyId && humanParty[0].partyId === npcParty[0]?.partyId,
    ),
    relationshipsAutonomy: true,
  });

  await db.insert(auditLog).values({
    eventType: "npc.commitment_request",
    actorAccountId: opts.accountId,
    targetEntity: "politician",
    targetId: opts.npcPoliticianId,
    payload: {
      humanPoliticianId: opts.humanPoliticianId,
      accept: decision.accept,
      context: opts.context,
      reason: decision.reason,
    },
  });

  if (!decision.accept) {
    const delta = INTERACTION_DELTAS.legislative_oppose;
    await bumpNpcRelationship(
      db,
      opts.npcPoliticianId,
      opts.humanPoliticianId,
      delta.affinity * 0.25,
      delta.trust * 0.15,
    );
    await db.insert(npcAgentDecisionLog).values({
      politicianId: opts.npcPoliticianId,
      decisionType: "commitment_request",
      subjectRef: `${opts.context}:${opts.humanPoliticianId}`,
      choice: "refuse",
      gameDate: ws.gameDate,
      tickIndex: tick,
    });
    return {
      ok: true as const,
      accepted: false as const,
      remainingActions: spend.remaining,
      publicReason: "They declined to commit for now.",
    };
  }

  await db.insert(politicalCommitments).values({
    fromPoliticianId: opts.npcPoliticianId,
    toPoliticianId: opts.humanPoliticianId,
    context: opts.context,
    status: "explicit",
    subjectRef: opts.subjectRef ?? null,
    electionId: opts.electionId ?? null,
    billId: opts.billId ?? null,
    note: null,
  });
  const d = INTERACTION_DELTAS.endorsement_given;
  await bumpNpcRelationship(db, opts.npcPoliticianId, opts.humanPoliticianId, d.affinity, d.trust);
  await recordNpcMemory(db, {
    politicianId: opts.npcPoliticianId,
    kind: "commitment",
    summary: `Gave an explicit ${opts.context} commitment.`,
    otherPoliticianId: opts.humanPoliticianId,
    valence: 0.35,
    gameDate: ws.gameDate,
  });
  await db.insert(npcAgentDecisionLog).values({
    politicianId: opts.npcPoliticianId,
    decisionType: "commitment_request",
    subjectRef: `${opts.context}:${opts.humanPoliticianId}`,
    choice: "accept",
    gameDate: ws.gameDate,
    tickIndex: tick,
  });

  return {
    ok: true as const,
    accepted: true as const,
    remainingActions: spend.remaining,
    publicReason: "They agreed to a political commitment.",
  };
}

/** Active commitments from an NPC that should bias legislative choice. */
export async function loadLegislativeCommitmentBias(
  db: Database,
  npcPoliticianId: string,
  billId: string,
): Promise<number> {
  const rows = await db
    .select({
      toPoliticianId: politicalCommitments.toPoliticianId,
      status: politicalCommitments.status,
    })
    .from(politicalCommitments)
    .where(
      and(
        eq(politicalCommitments.fromPoliticianId, npcPoliticianId),
        eq(politicalCommitments.context, "legislative"),
        isNull(politicalCommitments.withdrawnAt),
        sql`(${politicalCommitments.billId} = ${billId} OR ${politicalCommitments.subjectRef} = ${billId} OR ${politicalCommitments.billId} is null)`,
      ),
    )
    .limit(8);
  if (!rows.length) return 0;
  // Soft bias toward yes when explicit/active commitments exist
  return rows.some(
    (r) =>
      r.status === "explicit" ||
      r.status === "accepted" ||
      r.status === "active" ||
      r.status === "likely_support",
  )
    ? 0.22
    : 0.08;
}

/**
 * After an NPC casts a legislative ballot, mark matching commitments fulfilled or broken.
 * Does not cast human ballots — humans retain autonomy.
 */
export async function settleLegislativeCommitmentsForBallot(
  db: Database,
  opts: {
    npcPoliticianId: string;
    billId: string;
    vote: string;
    gameDate: string;
  },
): Promise<{ fulfilled: number; broken: number }> {
  const rows = await db
    .select()
    .from(politicalCommitments)
    .where(
      and(
        eq(politicalCommitments.fromPoliticianId, opts.npcPoliticianId),
        eq(politicalCommitments.context, "legislative"),
        isNull(politicalCommitments.withdrawnAt),
        sql`(${politicalCommitments.billId} = ${opts.billId} OR ${politicalCommitments.subjectRef} = ${opts.billId})`,
        sql`${politicalCommitments.status} in ('explicit','accepted','active','likely_support')`,
      ),
    )
    .limit(12);

  let fulfilled = 0;
  let broken = 0;
  const supportive = opts.vote === "yes" || opts.vote === "aye" || opts.vote === "for";
  for (const row of rows) {
    if (supportive) {
      await db
        .update(politicalCommitments)
        .set({ status: "fulfilled" })
        .where(eq(politicalCommitments.id, row.id));
      await bumpNpcRelationship(
        db,
        opts.npcPoliticianId,
        row.toPoliticianId,
        INTERACTION_DELTAS.endorsement_given.affinity * 0.35,
        INTERACTION_DELTAS.endorsement_given.trust * 0.45,
      );
      fulfilled += 1;
    } else if (opts.vote === "no" || opts.vote === "nay" || opts.vote === "against") {
      await db
        .update(politicalCommitments)
        .set({ status: "broken" })
        .where(eq(politicalCommitments.id, row.id));
      await bumpNpcRelationship(
        db,
        opts.npcPoliticianId,
        row.toPoliticianId,
        INTERACTION_DELTAS.legislative_oppose.affinity * 0.5,
        INTERACTION_DELTAS.legislative_oppose.trust,
      );
      await recordNpcMemory(db, {
        politicianId: opts.npcPoliticianId,
        kind: "commitment_broken",
        summary: "Broke a legislative commitment.",
        otherPoliticianId: row.toPoliticianId,
        valence: -0.4,
        gameDate: opts.gameDate,
      });
      broken += 1;
    }
  }
  return { fulfilled, broken };
}

export async function withdrawPoliticalCommitment(
  db: Database,
  opts: {
    accountId: string;
    commitmentId: string;
    asPoliticianId: string;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [owned] = await db
    .select({ id: accountOwnership.id })
    .from(accountOwnership)
    .where(
      and(
        eq(accountOwnership.accountId, opts.accountId),
        eq(accountOwnership.politicianId, opts.asPoliticianId),
        isNull(accountOwnership.releasedAt),
      ),
    )
    .limit(1);
  if (!owned) return { ok: false, error: "You do not control that politician" };

  const [row] = await db
    .select()
    .from(politicalCommitments)
    .where(eq(politicalCommitments.id, opts.commitmentId))
    .limit(1);
  if (!row || row.withdrawnAt) return { ok: false, error: "Commitment not found" };
  if (
    row.toPoliticianId !== opts.asPoliticianId &&
    row.fromPoliticianId !== opts.asPoliticianId
  ) {
    return { ok: false, error: "Not a party to this commitment" };
  }

  await db
    .update(politicalCommitments)
    .set({ status: "withdrawn", withdrawnAt: new Date() })
    .where(eq(politicalCommitments.id, opts.commitmentId));
  return { ok: true };
}
