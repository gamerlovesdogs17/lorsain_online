import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  ne,
  notInArray,
  sql,
} from "drizzle-orm";
import {
  applyAffinityDelta,
  autonomyAllows,
  careerIntent,
  compareStrongestFirst,
  DEFAULT_MONTHLY_TIER_BUDGETS,
  electoralTargetFitsGoal,
  INTERACTION_DELTAS,
  mulberry32,
  npcAutonomyFromWorldMeta,
  npcCareerStrength,
  resolveSimulationNow,
} from "@lorsain/sim-core";
import { CANON_FIGURE_BY_ID } from "@lorsain/content/starting-figures";
import type { Database } from "../index";
import {
  auditLog,
  candidacies,
  elections,
  electionWindows,
  legislativeVotes,
  npcAgentDecisionLog,
  npcAgentGoals,
  npcAgentMemories,
  npcAgentProfiles,
  npcAgentRelationships,
  partyMemberships,
  politicalEndorsements,
  politicians,
  worldState,
} from "../schema";
import { politicalCalendarActive } from "./monthly-political-ledger";
import {
  compareResolvedIdeologyCompatibility,
  resolvePoliticianIdeologies,
  resolvePoliticianIdeology,
} from "./ideology-resolution";
import { resolveOfficeSeniority } from "./office-seniority";
import {
  mergeScheduleDiagnosticsIntoMeta,
  scheduleMonthlyNpcAgents,
} from "./npc-decision-schedule";

const MAX_MEMORIES_PER_NPC = 24;
const SEED_BATCH = 80;

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function traitsFromCanonOrNpc(
  npcTraits: unknown,
  canonSeedId: string | null,
  seed: number,
): {
  ideology: Record<string, number>;
  traits: Record<string, number>;
  ambition: number;
  partyLoyalty: number;
} {
  const stored = (npcTraits && typeof npcTraits === "object" ? npcTraits : {}) as {
    ideology?: Record<string, number>;
    traits?: Record<string, number>;
  };
  const fig = canonSeedId ? CANON_FIGURE_BY_ID[canonSeedId] : undefined;
  const ideology =
    (stored.ideology && Object.keys(stored.ideology).length > 0
      ? stored.ideology
      : fig?.ideology) ?? {};
  // Never invent UUID-seeded ideology when we have empty objects — leave empty;
  // only use RNG for ambition/loyalty trait scalars when missing.
  const traits = {
    ...(fig?.traits ?? {}),
    ...(stored.traits ?? {}),
  };
  const rnd = mulberry32(seed ^ 0x9e3779b9);
  const ambition =
    typeof traits.ambition === "number"
      ? traits.ambition
      : Number((0.35 + rnd() * 0.5).toFixed(3));
  const partyLoyalty =
    typeof traits.loyalty === "number"
      ? traits.loyalty
      : typeof traits.partyLoyalty === "number"
        ? traits.partyLoyalty
        : Number((0.4 + rnd() * 0.45).toFixed(3));
  return {
    ideology: { ...ideology },
    traits: { ...traits, ambition, partyLoyalty },
    ambition,
    partyLoyalty,
  };
}

/** Seed profiles/goals for active NPCs missing agent rows. Uses canonical ideology. */
export async function ensureNpcAgentProfiles(db: Database, limit = SEED_BATCH) {
  const existing = await db.select({ id: npcAgentProfiles.politicianId }).from(npcAgentProfiles);
  const existingIds = existing.map((r) => r.id);
  const missing = await db
    .select({
      id: politicians.id,
      canonSeedId: politicians.canonSeedId,
      npcTraits: politicians.npcTraits,
    })
    .from(politicians)
    .where(
      and(
        eq(politicians.isNpc, true),
        eq(politicians.activityStatus, "active"),
        existingIds.length ? notInArray(politicians.id, existingIds) : undefined,
      ),
    )
    .limit(limit);
  if (missing.length === 0) return { seeded: 0 };

  for (const row of missing) {
    const seed = hashId(row.id);
    const derived = traitsFromCanonOrNpc(row.npcTraits, row.canonSeedId, seed);
    await db
      .insert(npcAgentProfiles)
      .values({
        politicianId: row.id,
        ideology: derived.ideology,
        traits: derived.traits,
        issuePriorities: {
          ISS_WELFARE: Number((0.3 + (seed % 50) / 100).toFixed(3)),
          ISS_HOUSING: Number((0.3 + ((seed >> 3) % 50) / 100).toFixed(3)),
        },
        ambition: String(derived.ambition),
        partyLoyalty: String(derived.partyLoyalty),
      })
      .onConflictDoNothing();

    const goalType =
      derived.ambition > 0.65
        ? "seek_office"
        : derived.ambition > 0.4
          ? "increase_influence"
          : "reputation";
    await db.insert(npcAgentGoals).values({
      politicianId: row.id,
      goalType,
      status: "active",
      horizon: "medium",
      priority: String(0.4 + derived.ambition * 0.4),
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
    const next = applyAffinityDelta(
      { affinity: Number(existing[0].affinity), trust: Number(existing[0].trust) },
      affinityDelta,
      trustDelta,
    );
    await db
      .update(npcAgentRelationships)
      .set({
        affinity: String(Number(next.affinity.toFixed(3))),
        trust: String(Number(next.trust.toFixed(3))),
        updatedAt: new Date(),
      })
      .where(eq(npcAgentRelationships.id, existing[0].id));
  } else {
    const next = applyAffinityDelta({ affinity: 0, trust: 0 }, affinityDelta, trustDelta);
    await db.insert(npcAgentRelationships).values({
      fromPoliticianId: fromId,
      toPoliticianId: toId,
      affinity: String(Number(next.affinity.toFixed(3))),
      trust: String(Number(next.trust.toFixed(3))),
    });
  }
}

/** Record a meaningful human↔NPC interaction as gameplay audit + agent memory/relationship. */
export async function recordHumanNpcInteraction(
  db: Database,
  opts: {
    humanPoliticianId: string;
    npcPoliticianId: string;
    kind: string;
    summary: string;
    affinityDelta?: number;
    accountId?: string | null;
    gameDate: string;
  },
) {
  await bumpNpcRelationship(
    db,
    opts.npcPoliticianId,
    opts.humanPoliticianId,
    opts.affinityDelta ?? 0.12,
    0.05,
  );
  await recordNpcMemory(db, {
    politicianId: opts.npcPoliticianId,
    kind: opts.kind,
    summary: opts.summary,
    otherPoliticianId: opts.humanPoliticianId,
    valence: opts.affinityDelta ?? 0.2,
    gameDate: opts.gameDate,
  });
  await db.insert(auditLog).values({
    eventType: `npc.interaction.${opts.kind}`,
    actorAccountId: opts.accountId ?? null,
    targetEntity: "politician",
    targetId: opts.npcPoliticianId,
    payload: {
      humanPoliticianId: opts.humanPoliticianId,
      summary: opts.summary,
    },
  });
}

async function pickEndorsementTarget(
  db: Database,
  agentId: string,
  agentResolved: Awaited<ReturnType<typeof resolvePoliticianIdeology>>,
  partyId: string,
  rnd: () => number,
): Promise<string | null> {
  const peers = await db
    .select({
      id: politicians.id,
      isNpc: politicians.isNpc,
    })
    .from(partyMemberships)
    .innerJoin(politicians, eq(partyMemberships.politicianId, politicians.id))
    .where(
      and(
        eq(partyMemberships.partyId, partyId),
        isNull(partyMemberships.leftAt),
        eq(politicians.activityStatus, "active"),
        ne(politicians.id, agentId),
      ),
    )
    .limit(40);

  if (!peers.length) return null;

  const peerIds = peers.map((p) => p.id);
  const ideoMap = await resolvePoliticianIdeologies(db, peerIds);

  const rels = await db
    .select()
    .from(npcAgentRelationships)
    .where(
      and(
        eq(npcAgentRelationships.fromPoliticianId, agentId),
        inArray(npcAgentRelationships.toPoliticianId, peerIds),
      ),
    );
  const relById = Object.fromEntries(rels.map((r) => [r.toPoliticianId, Number(r.affinity)]));

  const memories = await db
    .select()
    .from(npcAgentMemories)
    .where(
      and(
        eq(npcAgentMemories.politicianId, agentId),
        inArray(npcAgentMemories.otherPoliticianId, peerIds),
      ),
    )
    .limit(80);
  const memBoost = new Map<string, number>();
  for (const m of memories) {
    if (!m.otherPoliticianId) continue;
    memBoost.set(
      m.otherPoliticianId,
      (memBoost.get(m.otherPoliticianId) ?? 0) + Number(m.valence),
    );
  }

  let best: { id: string; score: number } | null = null;
  for (const peer of peers) {
    const peerResolved = ideoMap.get(peer.id);
    if (!peerResolved) continue;
    const compat = compareResolvedIdeologyCompatibility(agentResolved, peerResolved);
    if (!compat) continue;
    const aff = relById[peer.id] ?? 0;
    const mem = memBoost.get(peer.id) ?? 0;
    const humanBonus = peer.isNpc ? 0 : 0.08;
    const score =
      compat.compatibility * 1.2 + aff * 0.5 + mem * 0.25 + humanBonus + rnd() * 0.05;
    if (!best || score > best.score) best = { id: peer.id, score };
  }
  if (!best || best.score < 0.35) return null;
  return best.id;
}

/**
 * Fair, bounded monthly NPC review with tiered political attention.
 * Tier 1 (officeholders / urgent) get priority; Tier 3 rotates by lane.
 * Honours world_state.metadata.npcAutonomy category gates (Phase 9D).
 */
export async function runMonthlyNpcAgentPass(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { reviewed: 0, actions: 0 };
  if (!politicalCalendarActive(ws.metadata)) {
    return { reviewed: 0, actions: 0, reason: "calendar_inactive" as const };
  }

  const autonomy = npcAutonomyFromWorldMeta(ws.metadata);
  if (!autonomyAllows(autonomy, "career") && !autonomyAllows(autonomy, "relationships")) {
    return {
      reviewed: 0,
      actions: 0,
      reason: "autonomy_off" as const,
      autonomyLevel: autonomy.level,
    };
  }

  await ensureNpcAgentProfiles(db);

  const allAgents = await db
    .select({
      politicianId: npcAgentProfiles.politicianId,
      ambition: npcAgentProfiles.ambition,
      partyLoyalty: npcAgentProfiles.partyLoyalty,
      ideology: npcAgentProfiles.ideology,
    })
    .from(npcAgentProfiles)
    .innerJoin(politicians, eq(npcAgentProfiles.politicianId, politicians.id))
    .where(and(eq(politicians.isNpc, true), eq(politicians.activityStatus, "active")))
    .orderBy(asc(npcAgentProfiles.politicianId));

  const tick = Number(ws.tickIndex);
  const scheduled = await scheduleMonthlyNpcAgents(
    db,
    allAgents,
    tick,
    DEFAULT_MONTHLY_TIER_BUDGETS,
  );
  const agents = scheduled.agents;
  await db
    .update(worldState)
    .set({
      metadata: mergeScheduleDiagnosticsIntoMeta(ws.metadata, scheduled.diagnostics, tick),
    })
    .where(eq(worldState.id, ws.id));

  let actions = 0;
  let reviewed = 0;
  for (const agent of agents) {
    // Idempotent recovery: skip agents already reviewed this tick
    const priorReview = await db
      .select({ id: npcAgentDecisionLog.id })
      .from(npcAgentDecisionLog)
      .where(
        and(
          eq(npcAgentDecisionLog.politicianId, agent.politicianId),
          eq(npcAgentDecisionLog.tickIndex, tick),
          eq(npcAgentDecisionLog.decisionType, "monthly_review"),
        ),
      )
      .limit(1);
    if (priorReview[0]) continue;

    const rnd = mulberry32((hashId(agent.politicianId) ^ tick * 131) >>> 0);
    const resolvedIdeo = await resolvePoliticianIdeology(db, agent.politicianId);
    const ambition = Number(agent.ambition);
    const partyLoyalty = Number(agent.partyLoyalty);

    if (autonomyAllows(autonomy, "career")) {
      const office = await resolveOfficeSeniority(db, agent.politicianId);
      const strength = npcCareerStrength({
        ambition,
        partyLoyalty,
        office,
      });
      const intent = careerIntent({ ambition, strength, office });
      if (intent !== "hold" && rnd() < 0.45) {
        const goalType =
          intent === "seek_presidency"
            ? "seek_presidency"
            : intent === "retire_consider"
              ? "consider_retirement"
              : intent === "seek_assembly"
                ? "seek_assembly"
                : intent === "seek_party_leadership"
                  ? "seek_party_leadership"
                  : intent === "seek_ministry"
                    ? "seek_ministry"
                    : intent === "seek_caucus_leadership"
                      ? "seek_caucus_leadership"
                      : intent === "seek_party_office"
                        ? "seek_party_office"
                        : "seek_office";
        const goals = await db
          .select()
          .from(npcAgentGoals)
          .where(
            and(
              eq(npcAgentGoals.politicianId, agent.politicianId),
              eq(npcAgentGoals.status, "active"),
              eq(npcAgentGoals.goalType, goalType),
            ),
          )
          .limit(1);
        if (!goals[0]) {
          await db.insert(npcAgentGoals).values({
            politicianId: agent.politicianId,
            goalType,
            status: "active",
            horizon: intent === "seek_presidency" ? "long" : "near",
            priority: String(Math.min(0.95, 0.55 + ambition * 0.4)),
            targetRef: office,
          });
          await db.insert(npcAgentDecisionLog).values({
            politicianId: agent.politicianId,
            decisionType: "career_intent",
            choice: intent,
            subjectRef: office,
            gameDate: ws.gameDate,
            tickIndex: tick,
          });
          actions += 1;
        }
      } else if (ambition > 0.7 && rnd() < 0.35) {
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
    }

    // Compatibility-based endorsement (party colleagues + humans)
    if (
      autonomyAllows(autonomy, "relationships") &&
      rnd() < 0.18 &&
      partyLoyalty > 0.4
    ) {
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
        const targetId = await pickEndorsementTarget(
          db,
          agent.politicianId,
          resolvedIdeo,
          mem[0].partyId,
          rnd,
        );
        if (targetId) {
          const existing = await db
            .select({ id: politicalEndorsements.id })
            .from(politicalEndorsements)
            .where(
              and(
                eq(politicalEndorsements.fromPoliticianId, agent.politicianId),
                eq(politicalEndorsements.toPoliticianId, targetId),
                isNull(politicalEndorsements.withdrawnAt),
              ),
            )
            .limit(1);
          if (!existing[0]) {
            await db.insert(politicalEndorsements).values({
              fromPoliticianId: agent.politicianId,
              toPoliticianId: targetId,
              context: "general",
              statement: null,
            });
            const d = INTERACTION_DELTAS.endorsement_given;
            await bumpNpcRelationship(db, agent.politicianId, targetId, d.affinity, d.trust);
            await recordNpcMemory(db, {
              politicianId: agent.politicianId,
              kind: "endorsement",
              summary: "Issued a public endorsement based on political compatibility.",
              otherPoliticianId: targetId,
              valence: 0.4,
              gameDate: ws.gameDate,
            });
            await recordNpcMemory(db, {
              politicianId: targetId,
              kind: "endorsement",
              summary: "Received a public endorsement.",
              otherPoliticianId: agent.politicianId,
              valence: 0.5,
              gameDate: ws.gameDate,
            });
            await db.insert(auditLog).values({
              eventType: "npc.endorsement",
              targetEntity: "politician",
              targetId: targetId,
              payload: { from: agent.politicianId },
            });
            await db.insert(npcAgentDecisionLog).values({
              politicianId: agent.politicianId,
              decisionType: "endorsement",
              subjectRef: targetId,
              choice: "endorse",
              gameDate: ws.gameDate,
              tickIndex: tick,
            });
            actions += 1;
          }
        }
      }
    }

    // Sparse legislative sponsorship interest when seek_office / influence goals active
    if (autonomyAllows(autonomy, "legislative") && rnd() < 0.1) {
      const goals = await db
        .select()
        .from(npcAgentGoals)
        .where(
          and(
            eq(npcAgentGoals.politicianId, agent.politicianId),
            eq(npcAgentGoals.status, "active"),
          ),
        )
        .limit(3);
      const seeking = goals.some(
        (g) => g.goalType === "seek_office" || g.goalType === "increase_influence",
      );
      if (seeking) {
        const openVotes = await db
          .select({ id: legislativeVotes.id, billId: legislativeVotes.billId })
          .from(legislativeVotes)
          .where(eq(legislativeVotes.status, "open"))
          .limit(5);
        if (openVotes[0]) {
          await db.insert(npcAgentDecisionLog).values({
            politicianId: agent.politicianId,
            decisionType: "legislative_attention",
            subjectRef: openVotes[0].billId,
            choice: "monitor_vote",
            gameDate: ws.gameDate,
            tickIndex: tick,
          });
          await recordNpcMemory(db, {
            politicianId: agent.politicianId,
            kind: "legislative",
            summary: "Reviewed an open legislative vote against personal goals.",
            valence: 0.1,
            gameDate: ws.gameDate,
          });
          actions += 1;
        }
      }
    }

    await db.insert(npcAgentDecisionLog).values({
      politicianId: agent.politicianId,
      decisionType: "monthly_review",
      choice: "complete",
      gameDate: ws.gameDate,
      tickIndex: tick,
    });
    await db
      .update(npcAgentProfiles)
      .set({ updatedAt: new Date() })
      .where(eq(npcAgentProfiles.politicianId, agent.politicianId));
    reviewed += 1;
  }

  let filings = { attempted: 0, filed: 0 };
  if (autonomyAllows(autonomy, "campaign")) {
    filings = await attemptNpcCareerFilings(db, { tick, gameDate: ws.gameDate, cap: 16 });
    actions += filings.filed;
  }

  return {
    reviewed,
    actions,
    pool: allAgents.length,
    batch: agents.length,
    filings,
    autonomyLevel: autonomy.level,
    schedule: scheduled.diagnostics,
  };
}

/**
 * NPCs with active seek_office / seek_presidency goals file into open windows
 * when campaign autonomy is enabled. Never touches human-owned politicians.
 */
export async function attemptNpcCareerFilings(
  db: Database,
  opts: { tick: number; gameDate: string; cap?: number },
): Promise<{ attempted: number; filed: number }> {
  const cap = opts.cap ?? 16;
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "file_candidacy");
  if (!pauseGate.ok) return { attempted: 0, filed: 0 };

  const [wsRow] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const now = resolveSimulationNow(wsRow?.metadata);

  const openWindows = await db
    .select({
      electionId: electionWindows.electionId,
      constituencyId: elections.constituencyId,
      electionType: elections.electionType,
      filingOpensAt: electionWindows.filingOpensAt,
      filingClosesAt: electionWindows.filingClosesAt,
    })
    .from(electionWindows)
    .innerJoin(elections, eq(elections.id, electionWindows.electionId))
    .where(
      and(
        isNull(elections.resolvedAt),
        lte(electionWindows.filingOpensAt, now),
        gt(electionWindows.filingClosesAt, now),
      ),
    )
    .limit(80);

  if (!openWindows.length) return { attempted: 0, filed: 0 };

  const seekersRaw = await db
    .select({
      politicianId: npcAgentGoals.politicianId,
      goalType: npcAgentGoals.goalType,
      homeConstituencyId: politicians.homeConstituencyId,
      ambition: npcAgentProfiles.ambition,
      partyLoyalty: npcAgentProfiles.partyLoyalty,
    })
    .from(npcAgentGoals)
    .innerJoin(politicians, eq(politicians.id, npcAgentGoals.politicianId))
    .leftJoin(npcAgentProfiles, eq(npcAgentProfiles.politicianId, politicians.id))
    .where(
      and(
        eq(npcAgentGoals.status, "active"),
        inArray(npcAgentGoals.goalType, [
          "seek_office",
          "seek_assembly",
          "seek_presidency",
          "seek_party_leadership",
          "seek_ministry",
        ]),
        eq(politicians.isNpc, true),
        eq(politicians.activityStatus, "active"),
      ),
    )
    .limit(120);

  // Standing recognition feeds placement strength (not a universal power score).
  const { politicianPoliticalStanding } = await import("../schema");
  const { standingRecognitionScore } = await import("@lorsain/sim-core");
  const standingByPol = new Map<string, number>();
  for (const s of seekersRaw) {
    const [row] = await db
      .select()
      .from(politicianPoliticalStanding)
      .where(eq(politicianPoliticalStanding.politicianId, s.politicianId))
      .limit(1);
    if (row) {
      standingByPol.set(
        s.politicianId,
        standingRecognitionScore({
          publicRecognition: Number(row.publicRecognition),
          constituencyFamiliarity: Number(row.constituencyFamiliarity),
          partyInfluence: Number(row.partyInfluence),
        }),
      );
    }
  }

  // Strongest NPCs file first (AHD candidatePlacement ordering)
  const seekers = [...seekersRaw].sort((a, b) =>
    compareStrongestFirst(
      {
        politicianId: a.politicianId,
        ambition: Number(a.ambition ?? 0.5),
        partyLoyalty: Number(a.partyLoyalty ?? 0.5),
        recognition: standingByPol.get(a.politicianId) ?? 0.2,
      },
      {
        politicianId: b.politicianId,
        ambition: Number(b.ambition ?? 0.5),
        partyLoyalty: Number(b.partyLoyalty ?? 0.5),
        recognition: standingByPol.get(b.politicianId) ?? 0.2,
      },
    ),
  );

  let attempted = 0;
  let filed = 0;
  const { rebuildElectionElectorate } = await import("./electorate-rebuild");

  const meta =
    wsRow?.metadata && typeof wsRow.metadata === "object"
      ? (wsRow.metadata as Record<string, unknown>)
      : {};
  const partyPriorityMap =
    meta.partyElectoralPriorities && typeof meta.partyElectoralPriorities === "object"
      ? (meta.partyElectoralPriorities as Record<
          string,
          { priorities?: Array<{ constituencyId: string; weight: number }> }
        >)
      : {};

  for (const seeker of seekers) {
    if (filed >= cap) break;
    const memEarly = await db
      .select({ partyId: partyMemberships.partyId })
      .from(partyMemberships)
      .where(
        and(
          eq(partyMemberships.politicianId, seeker.politicianId),
          isNull(partyMemberships.leftAt),
        ),
      )
      .limit(1);
    const priorityWeights = new Map<string, number>();
    const partyPri = memEarly[0]?.partyId ? partyPriorityMap[memEarly[0].partyId] : null;
    if (partyPri?.priorities) {
      for (const p of partyPri.priorities) {
        if (p?.constituencyId) priorityWeights.set(p.constituencyId, Number(p.weight) || 0);
      }
    }

    const targets = openWindows
      .filter((w) =>
        electoralTargetFitsGoal({
          goalType: seeker.goalType,
          electionType: w.electionType,
          constituencyId: w.constituencyId,
          homeConstituencyId: seeker.homeConstituencyId,
        }),
      )
      .sort((a, b) => {
        const wa = a.constituencyId ? (priorityWeights.get(a.constituencyId) ?? 0) : 0;
        const wb = b.constituencyId ? (priorityWeights.get(b.constituencyId) ?? 0) : 0;
        if (wb !== wa) return wb - wa;
        // Prefer home seat when weights tie
        const ha = a.constituencyId === seeker.homeConstituencyId ? 1 : 0;
        const hb = b.constituencyId === seeker.homeConstituencyId ? 1 : 0;
        return hb - ha;
      });
    for (const t of targets) {
      if (filed >= cap) break;
      attempted += 1;
      const existing = await db
        .select({ id: candidacies.id })
        .from(candidacies)
        .where(
          and(
            eq(candidacies.electionId, t.electionId),
            eq(candidacies.politicianId, seeker.politicianId),
            isNull(candidacies.withdrewAt),
          ),
        )
        .limit(1);
      if (existing[0]) continue;

      const mem = memEarly;

      await db.insert(candidacies).values({
        electionId: t.electionId,
        politicianId: seeker.politicianId,
        partyId: mem[0]?.partyId ?? null,
      });
      await rebuildElectionElectorate(db, t.electionId);
      await db.insert(npcAgentDecisionLog).values({
        politicianId: seeker.politicianId,
        decisionType: "career_filing",
        subjectRef: t.electionId,
        choice: seeker.goalType,
        gameDate: opts.gameDate,
        tickIndex: opts.tick,
      });
      await db.insert(auditLog).values({
        eventType: "npc.career_filing",
        targetEntity: "election",
        targetId: t.electionId,
        payload: { politicianId: seeker.politicianId, goalType: seeker.goalType },
      });
      filed += 1;
    }
  }

  return { attempted, filed };
}

export async function npcAgentStats(db: Database) {
  const [profiles] = await db.select({ n: count() }).from(npcAgentProfiles);
  const [goals] = await db
    .select({ n: count() })
    .from(npcAgentGoals)
    .where(eq(npcAgentGoals.status, "active"));
  return { profiles: Number(profiles?.n ?? 0), activeGoals: Number(goals?.n ?? 0) };
}
