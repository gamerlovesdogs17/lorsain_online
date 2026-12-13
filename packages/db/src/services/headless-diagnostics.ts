/**
 * Snapshot diagnostics for headless long-horizon runs (Phase 9L).
 * Public aggregates only — never expose hidden electorate truth.
 */
import { and, count, eq, isNull, sql } from "drizzle-orm";
import { npcAutonomyFromWorldMeta } from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  assemblySeats,
  bills,
  candidacies,
  elections,
  npcAgentDecisionLog,
  npcAgentGoals,
  npcAgentProfiles,
  npcAgentRelationships,
  parties,
  politicians,
  worldState,
} from "../schema";

export type HeadlessDiagnostics = {
  capturedAt: string;
  gameDate: string;
  tickIndex: number;
  processingTickIndex: number | null;
  autonomyLevel: string;
  politicians: { total: number; npc: number; human: number; active: number };
  assembly: { occupied: number; vacant: number };
  parties: number;
  elections: { total: number; openish: number };
  candidacies: number;
  legislation: { totalBills: number; introduced: number };
  npcAgents: {
    profiles: number;
    activeGoals: number;
    relationships: number;
    decisionsLogged: number;
  };
};

export async function collectHeadlessDiagnostics(db: Database): Promise<HeadlessDiagnostics> {
  const [ws] = await db.select().from(worldState).limit(1);
  const meta = (ws?.metadata && typeof ws.metadata === "object" ? ws.metadata : {}) as Record<
    string,
    unknown
  >;
  const autonomy = npcAutonomyFromWorldMeta(meta);

  const [polTotal] = await db.select({ n: count() }).from(politicians);
  const [polNpc] = await db
    .select({ n: count() })
    .from(politicians)
    .where(eq(politicians.isNpc, true));
  const [polActive] = await db
    .select({ n: count() })
    .from(politicians)
    .where(eq(politicians.activityStatus, "active"));

  const [seatOcc] = await db
    .select({ n: count() })
    .from(assemblySeats)
    .where(and(sql`${assemblySeats.politicianId} is not null`, isNull(assemblySeats.vacatedAt)));
  const [seatAll] = await db.select({ n: count() }).from(assemblySeats);

  const [partyN] = await db.select({ n: count() }).from(parties);
  const [elecN] = await db.select({ n: count() }).from(elections);
  const [elecOpen] = await db
    .select({ n: count() })
    .from(elections)
    .where(sql`${elections.status} in ('scheduled', 'campaign', 'voting', 'open')`);
  const [candN] = await db.select({ n: count() }).from(candidacies);
  const [billN] = await db.select({ n: count() }).from(bills);
  const [billIntro] = await db
    .select({ n: count() })
    .from(bills)
    .where(sql`${bills.status} in ('introduced', 'in_committee', 'floor', 'open')`);

  const [profN] = await db.select({ n: count() }).from(npcAgentProfiles);
  const [goalN] = await db
    .select({ n: count() })
    .from(npcAgentGoals)
    .where(eq(npcAgentGoals.status, "active"));
  const [relN] = await db.select({ n: count() }).from(npcAgentRelationships);
  const [decN] = await db.select({ n: count() }).from(npcAgentDecisionLog);

  const total = Number(polTotal?.n ?? 0);
  const npc = Number(polNpc?.n ?? 0);
  const occupied = Number(seatOcc?.n ?? 0);
  const seats = Number(seatAll?.n ?? 0);

  return {
    capturedAt: new Date().toISOString(),
    gameDate: ws?.gameDate ?? "unknown",
    tickIndex: Number(ws?.tickIndex ?? 0),
    processingTickIndex:
      typeof meta.processingTickIndex === "number" ? meta.processingTickIndex : null,
    autonomyLevel: autonomy.level,
    politicians: {
      total,
      npc,
      human: Math.max(0, total - npc),
      active: Number(polActive?.n ?? 0),
    },
    assembly: { occupied, vacant: Math.max(0, seats - occupied) },
    parties: Number(partyN?.n ?? 0),
    elections: { total: Number(elecN?.n ?? 0), openish: Number(elecOpen?.n ?? 0) },
    candidacies: Number(candN?.n ?? 0),
    legislation: {
      totalBills: Number(billN?.n ?? 0),
      introduced: Number(billIntro?.n ?? 0),
    },
    npcAgents: {
      profiles: Number(profN?.n ?? 0),
      activeGoals: Number(goalN?.n ?? 0),
      relationships: Number(relN?.n ?? 0),
      decisionsLogged: Number(decN?.n ?? 0),
    },
  };
}
