/**
 * Authoritative NPC response to a human endorsement request (Phase 9E).
 */
import { and, eq, isNull } from "drizzle-orm";
import {
  autonomyAllows,
  evaluateNpcEndorsementRequest,
  INTERACTION_DELTAS,
  npcAutonomyFromWorldMeta,
} from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  auditLog,
  npcAgentProfiles,
  npcAgentRelationships,
  partyMemberships,
  politicalEndorsements,
  politicians,
  worldState,
} from "../schema";
import { bumpNpcRelationship, recordNpcMemory } from "./npc-agents-authoritative";

function ideologyDistance(
  a: Record<string, number> | null | undefined,
  b: Record<string, number> | null | undefined,
): number {
  if (!a || !b) return 0.5;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  if (keys.size === 0) return 0.5;
  let dist = 0;
  let n = 0;
  for (const k of keys) {
    dist += Math.abs((a[k] ?? 0) - (b[k] ?? 0));
    n += 1;
  }
  return n ? Math.min(1, dist / n) : 0.5;
}

export async function requestNpcEndorsement(
  db: Database,
  opts: {
    humanPoliticianId: string;
    npcPoliticianId: string;
    accountId: string;
    statement?: string | null;
  },
) {
  if (opts.humanPoliticianId === opts.npcPoliticianId) {
    return { ok: false as const, error: "Cannot request from yourself" };
  }

  const [npc] = await db
    .select({
      id: politicians.id,
      isNpc: politicians.isNpc,
      activityStatus: politicians.activityStatus,
      npcTraits: politicians.npcTraits,
    })
    .from(politicians)
    .where(eq(politicians.id, opts.npcPoliticianId))
    .limit(1);
  if (!npc?.isNpc) return { ok: false as const, error: "Target is not an NPC politician" };
  if (npc.activityStatus !== "active") {
    return { ok: false as const, error: "Politician is not active" };
  }

  const [ws] = await db.select().from(worldState).limit(1);
  const autonomy = npcAutonomyFromWorldMeta(ws?.metadata);

  const existing = await db
    .select({ id: politicalEndorsements.id })
    .from(politicalEndorsements)
    .where(
      and(
        eq(politicalEndorsements.fromPoliticianId, opts.npcPoliticianId),
        eq(politicalEndorsements.toPoliticianId, opts.humanPoliticianId),
        isNull(politicalEndorsements.withdrawnAt),
      ),
    )
    .limit(1);
  if (existing[0]) return { ok: false as const, error: "Already endorsed by this politician" };

  const [profile] = await db
    .select()
    .from(npcAgentProfiles)
    .where(eq(npcAgentProfiles.politicianId, opts.npcPoliticianId))
    .limit(1);

  const humanTraits = await db
    .select({ npcTraits: politicians.npcTraits })
    .from(politicians)
    .where(eq(politicians.id, opts.humanPoliticianId))
    .limit(1);
  const humanIdeo =
    (humanTraits[0]?.npcTraits as { ideology?: Record<string, number> } | null)?.ideology ?? {};
  const npcIdeo =
    (profile?.ideology as Record<string, number> | undefined) ??
    ((npc.npcTraits as { ideology?: Record<string, number> } | null)?.ideology ?? {});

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

  const decision = evaluateNpcEndorsementRequest({
    ideologyDistance: ideologyDistance(npcIdeo, humanIdeo),
    affinity: rel ? Number(rel.affinity) : 0,
    partyLoyalty: profile ? Number(profile.partyLoyalty) : 0.5,
    sameParty: Boolean(
      humanParty[0]?.partyId && humanParty[0].partyId === npcParty[0]?.partyId,
    ),
    relationshipsAutonomy: autonomyAllows(autonomy, "relationships"),
  });

  const gameDate = ws?.gameDate ?? "2028-01-01";
  const tick = Number(ws?.tickIndex ?? 0);

  await db.insert(auditLog).values({
    eventType: "npc.endorsement_request",
    actorAccountId: opts.accountId,
    targetEntity: "politician",
    targetId: opts.npcPoliticianId,
    payload: {
      humanPoliticianId: opts.humanPoliticianId,
      accept: decision.accept,
      reason: decision.reason,
      // score kept for admin diagnostics only — not shown to players
      score: decision.score,
    },
  });

  await recordNpcMemory(db, {
    politicianId: opts.npcPoliticianId,
    kind: "endorsement_request",
    summary: decision.accept
      ? "Agreed to endorse a colleague after a private approach."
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
    return {
      ok: true as const,
      accepted: false as const,
      publicReason:
        decision.reason === "opposed"
          ? "They remain politically opposed."
          : decision.reason === "autonomy_off"
            ? "NPC relationship activity is currently disabled."
            : "They declined for now.",
    };
  }

  await db.insert(politicalEndorsements).values({
    fromPoliticianId: opts.npcPoliticianId,
    toPoliticianId: opts.humanPoliticianId,
    context: "general",
    statement: opts.statement?.slice(0, 500) ?? null,
  });
  const d = INTERACTION_DELTAS.endorsement_given;
  await bumpNpcRelationship(
    db,
    opts.npcPoliticianId,
    opts.humanPoliticianId,
    d.affinity,
    d.trust,
  );
  await db.insert(auditLog).values({
    eventType: "npc.endorsement",
    actorAccountId: opts.accountId,
    targetEntity: "politician",
    targetId: opts.humanPoliticianId,
    payload: { from: opts.npcPoliticianId, via: "request", tick },
  });

  return {
    ok: true as const,
    accepted: true as const,
    publicReason:
      decision.reason === "friendly"
        ? "They agreed — relations already looked cooperative."
        : decision.reason === "loyal_but_wary"
          ? "Party loyalty carried the day despite caution."
          : "They judged your politics close enough to endorse.",
  };
}
