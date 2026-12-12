import { and, asc, count, desc, eq, inArray, isNull, ne, notInArray } from "drizzle-orm";
import { mulberry32 } from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  npcAgentDecisionLog,
  npcAgentGoals,
  npcAgentMemories,
  npcAgentProfiles,
  npcAgentRelationships,
  partyMemberships,
  politicians,
  politicalEndorsements,
  worldState,
} from "../schema";

const MAX_MEMORIES_PER_NPC = 24;
const SEED_BATCH = 80;
const MONTHLY_DECISION_CAP = 40;

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function defaultIdeology(seed: number) {
  const rnd = mulberry32(seed);
  return {
    economic: Number((rnd() * 2 - 1).toFixed(3)),
    social: Number((rnd() * 2 - 1).toFixed(3)),
    authority: Number((rnd() * 2 - 1).toFixed(3)),
    green: Number((rnd() * 2 - 1).toFixed(3)),
  };
}

function defaultTraits(seed: number) {
  const rnd = mulberry32(seed ^ 0x9e3779b9);
  return {
    ambition: Number(rnd().toFixed(3)),
    integrity: Number(rnd().toFixed(3)),
    pragmatism: Number(rnd().toFixed(3)),
    partyLoyalty: Number(rnd().toFixed(3)),
  };
}

/** Seed profiles/goals for active NPCs missing agent rows. Idempotent. */
export async function ensureNpcAgentProfiles(db: Database, limit = SEED_BATCH) {
  const existing = await db.select({ id: npcAgentProfiles.politicianId }).from(npcAgentProfiles);
  const existingIds = existing.map((r) => r.id);
  const missingQuery = db
    .select({ id: politicians.id })
    .from(politicians)
    .where(
      and(
        eq(politicians.isNpc, true),
        eq(politicians.activityStatus, "active"),
        existingIds.length ? notInArray(politicians.id, existingIds) : undefined,
      ),
    )
    .limit(limit);
  const missing = await missingQuery;
  if (missing.length === 0) return { seeded: 0 };

  for (const row of missing) {
    const seed = hashId(row.id);
    const traits = defaultTraits(seed);
    await db
      .insert(npcAgentProfiles)
      .values({
        politicianId: row.id,
        ideology: defaultIdeology(seed),
        traits,
        issuePriorities: {
          ISS_WELFARE: Number((0.3 + (seed % 50) / 100).toFixed(3)),
          ISS_HOUSING: Number((0.3 + ((seed >> 3) % 50) / 100).toFixed(3)),
        },
        ambition: String(traits.ambition),
        partyLoyalty: String(traits.partyLoyalty),
      })
      .onConflictDoNothing();

    const goalType =
      traits.ambition > 0.65
        ? "seek_office"
        : traits.ambition > 0.4
          ? "increase_influence"
          : "reputation";
    await db.insert(npcAgentGoals).values({
      politicianId: row.id,
      goalType,
      status: "active",
      horizon: "medium",
      priority: String(0.4 + traits.ambition * 0.4),
    });
  }
  return { seeded: missing.length };
}

export async function recordNpcMemory(
  db: Database,
  opts: {
    politicianId: string;
    kind: string;
    summary: string;
    otherPoliticianId?: string | null;
    valence?: number;
    durability?: string;
    gameDate: string;
  },
) {
  await db.insert(npcAgentMemories).values({
    politicianId: opts.politicianId,
    kind: opts.kind,
    summary: opts.summary.slice(0, 280),
    otherPoliticianId: opts.otherPoliticianId ?? null,
    valence: String(opts.valence ?? 0),
    durability: opts.durability ?? "normal",
    gameDate: opts.gameDate,
  });

  const old = await db
    .select({ id: npcAgentMemories.id })
    .from(npcAgentMemories)
    .where(eq(npcAgentMemories.politicianId, opts.politicianId))
    .orderBy(desc(npcAgentMemories.createdAt))
    .offset(MAX_MEMORIES_PER_NPC);
  if (old.length) {
    await db.delete(npcAgentMemories).where(
      inArray(
        npcAgentMemories.id,
        old.map((r) => r.id),
      ),
    );
  }
}

export async function bumpNpcRelationship(
  db: Database,
  fromId: string,
  toId: string,
  affinityDelta: number,
  trustDelta = 0,
) {
  if (fromId === toId) return;
  const existing = await db
    .select()
    .from(npcAgentRelationships)
    .where(
      and(
        eq(npcAgentRelationships.fromPoliticianId, fromId),
        eq(npcAgentRelationships.toPoliticianId, toId),
      ),
    )
    .limit(1);
  if (existing[0]) {
    const nextAff = Math.max(-1, Math.min(1, Number(existing[0].affinity) + affinityDelta));
    const nextTrust = Math.max(-1, Math.min(1, Number(existing[0].trust) + trustDelta));
    await db
      .update(npcAgentRelationships)
      .set({
        affinity: String(Number(nextAff.toFixed(3))),
        trust: String(Number(nextTrust.toFixed(3))),
        updatedAt: new Date(),
      })
      .where(eq(npcAgentRelationships.id, existing[0].id));
  } else {
    await db.insert(npcAgentRelationships).values({
      fromPoliticianId: fromId,
      toPoliticianId: toId,
      affinity: String(Math.max(-1, Math.min(1, affinityDelta))),
      trust: String(Math.max(-1, Math.min(1, trustDelta))),
    });
  }
}

/**
 * Monthly NPC goal review + a few opportunity actions (endorsements among NPCs).
 * Capped for 512 MB worker. Skips when paused. Never touches human politicians as actors.
 */
export async function runMonthlyNpcAgentPass(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { reviewed: 0, actions: 0 };
  const meta = (ws.metadata ?? {}) as Record<string, unknown>;
  if (meta.paused === true) return { reviewed: 0, actions: 0, reason: "paused" as const };

  await ensureNpcAgentProfiles(db);

  const agents = await db
    .select({
      politicianId: npcAgentProfiles.politicianId,
      ambition: npcAgentProfiles.ambition,
      partyLoyalty: npcAgentProfiles.partyLoyalty,
    })
    .from(npcAgentProfiles)
    .innerJoin(politicians, eq(npcAgentProfiles.politicianId, politicians.id))
    .where(and(eq(politicians.isNpc, true), eq(politicians.activityStatus, "active")))
    .orderBy(asc(npcAgentProfiles.politicianId))
    .limit(MONTHLY_DECISION_CAP);

  let actions = 0;
  const tick = Number(ws.tickIndex);
  for (const agent of agents) {
    const rnd = mulberry32((hashId(agent.politicianId) ^ tick * 131) >>> 0);
    // Goal review: high ambition without office-seeking goal → add seek_office
    if (Number(agent.ambition) > 0.7 && rnd() < 0.35) {
      const goals = await db
        .select()
        .from(npcAgentGoals)
        .where(
          and(
            eq(npcAgentGoals.politicianId, agent.politicianId),
            eq(npcAgentGoals.status, "active"),
            eq(npcAgentGoals.goalType, "seek_office"),
          ),
        )
        .limit(1);
      if (!goals[0]) {
        await db.insert(npcAgentGoals).values({
          politicianId: agent.politicianId,
          goalType: "seek_office",
          status: "active",
          horizon: "near",
          priority: String(0.7),
        });
        await db.insert(npcAgentDecisionLog).values({
          politicianId: agent.politicianId,
          decisionType: "goal_review",
          choice: "add_seek_office",
          gameDate: ws.gameDate,
          tickIndex: tick,
        });
        actions += 1;
      }
    }

    // Sparse NPC→NPC endorsement when loyalty/ambition aligns
    if (rnd() < 0.12 && Number(agent.partyLoyalty) > 0.55) {
      const mem = await db
        .select({ partyId: partyMemberships.partyId })
        .from(partyMemberships)
        .where(
          and(
            eq(partyMemberships.politicianId, agent.politicianId),
            isNull(partyMemberships.leftAt),
          ),
        )
        .limit(1);
      if (mem[0]) {
        const peers = await db
          .select({ id: politicians.id })
          .from(partyMemberships)
          .innerJoin(politicians, eq(partyMemberships.politicianId, politicians.id))
          .where(
            and(
              eq(partyMemberships.partyId, mem[0].partyId),
              isNull(partyMemberships.leftAt),
              eq(politicians.isNpc, true),
              eq(politicians.activityStatus, "active"),
              ne(politicians.id, agent.politicianId),
            ),
          )
          .limit(8);
        const target = peers[Math.floor(rnd() * peers.length)];
        if (target) {
          const existing = await db
            .select({ id: politicalEndorsements.id })
            .from(politicalEndorsements)
            .where(
              and(
                eq(politicalEndorsements.fromPoliticianId, agent.politicianId),
                eq(politicalEndorsements.toPoliticianId, target.id),
                isNull(politicalEndorsements.withdrawnAt),
              ),
            )
            .limit(1);
          if (!existing[0]) {
            await db.insert(politicalEndorsements).values({
              fromPoliticianId: agent.politicianId,
              toPoliticianId: target.id,
              context: "general",
              statement: null,
            });
            await bumpNpcRelationship(db, agent.politicianId, target.id, 0.15, 0.05);
            await recordNpcMemory(db, {
              politicianId: agent.politicianId,
              kind: "endorsement",
              summary: "Issued a public endorsement within the party.",
              otherPoliticianId: target.id,
              valence: 0.4,
              gameDate: ws.gameDate,
            });
            await recordNpcMemory(db, {
              politicianId: target.id,
              kind: "endorsement",
              summary: "Received a public endorsement from a party colleague.",
              otherPoliticianId: agent.politicianId,
              valence: 0.5,
              gameDate: ws.gameDate,
            });
            await db.insert(npcAgentDecisionLog).values({
              politicianId: agent.politicianId,
              decisionType: "endorsement",
              subjectRef: target.id,
              choice: "endorse",
              gameDate: ws.gameDate,
              tickIndex: tick,
            });
            actions += 1;
          }
        }
      }
    }
  }

  return { reviewed: agents.length, actions };
}

export async function npcAgentStats(db: Database) {
  const [profiles] = await db.select({ n: count() }).from(npcAgentProfiles);
  const [goals] = await db
    .select({ n: count() })
    .from(npcAgentGoals)
    .where(eq(npcAgentGoals.status, "active"));
  return { profiles: Number(profiles?.n ?? 0), activeGoals: Number(goals?.n ?? 0) };
}
