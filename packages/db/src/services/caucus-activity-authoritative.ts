/**
 * Caucus (faction) organizational activity — priorities & legislative recommendations.
 * Soft influence only: biases NPC considerations; never casts human ballots or grants
 * constitutional powers.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../index";
import {
  auditLog,
  bills,
  partyFactions,
  partyMemberships,
  politicians,
  worldState,
} from "../schema";
import { assertNotPausedForCompetitiveAction } from "./pause-action-gate";
import { updateWorldMetadata } from "./world-metadata";
import { getFactionPlatform } from "./faction-platform-authoritative";

export type CaucusLegislativeRec = {
  billId: string | null;
  stance: "support" | "oppose" | "watch";
  note?: string;
  setBy: string;
  tick: number;
};

export type CaucusActivityState = {
  legislativeRec?: CaucusLegislativeRec | null;
  priorityIssues?: Array<{ issueId: string; weight: number }>;
  updatedAt?: string;
};

function readMap(meta: unknown): Record<string, CaucusActivityState> {
  if (!meta || typeof meta !== "object") return {};
  const raw = (meta as Record<string, unknown>).caucusActivity;
  if (!raw || typeof raw !== "object") return {};
  return { ...(raw as Record<string, CaucusActivityState>) };
}

async function assertCaucusOfficer(
  db: Database,
  politicianId: string,
  factionId: string,
): Promise<{ ok: true; partyId: string } | { ok: false; error: string }> {
  const [faction] = await db
    .select()
    .from(partyFactions)
    .where(eq(partyFactions.id, factionId))
    .limit(1);
  if (!faction) return { ok: false, error: "Unknown caucus" };

  const [mem] = await db
    .select()
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.politicianId, politicianId),
        eq(partyMemberships.partyId, faction.partyId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);
  if (!mem) return { ok: false, error: "Not a party member" };
  const inFaction = mem.factionId === factionId;
  const role = (mem.role ?? "").toLowerCase();
  const officer =
    inFaction &&
    (role === "leader" ||
      role === "whip" ||
      role === "deputy" ||
      role === "deputy_leader" ||
      role === "caucus_leader" ||
      role === "faction_leader" ||
      role === "caucus_chair" ||
      role === "caucus_officer" ||
      role === "spokesperson");
  // Party leader may also set caucus recs when in that caucus
  if (!officer && !(inFaction && role === "leader")) {
    return { ok: false, error: "Only caucus officers may set recommendations" };
  }
  return { ok: true, partyId: faction.partyId };
}

export async function setCaucusLegislativeRecommendation(
  db: Database,
  opts: {
    accountId: string;
    politicianId: string;
    factionId: string;
    billId: string | null;
    stance: "support" | "oppose" | "watch";
    note?: string | null;
  },
) {
  const pause = await assertNotPausedForCompetitiveAction(db, "caucus_recommendation");
  if (!pause.ok) return { ok: false as const, error: pause.error };

  const auth = await assertCaucusOfficer(db, opts.politicianId, opts.factionId);
  if (!auth.ok) return { ok: false as const, error: auth.error };

  if (opts.billId) {
    const [bill] = await db.select({ id: bills.id }).from(bills).where(eq(bills.id, opts.billId)).limit(1);
    if (!bill) return { ok: false as const, error: "Unknown bill" };
  }

  const [ws] = await db.select().from(worldState).limit(1);
  const tick = ws ? Number(ws.tickIndex) : 0;
  const rec: CaucusLegislativeRec = {
    billId: opts.billId,
    stance: opts.stance,
    note: opts.note?.slice(0, 160) ?? undefined,
    setBy: opts.politicianId,
    tick,
  };

  await updateWorldMetadata(db, (m) => {
    const map = readMap(m);
    const prior = map[opts.factionId] ?? {};
    map[opts.factionId] = {
      ...prior,
      legislativeRec: rec,
      updatedAt: new Date().toISOString(),
    };
    return { ...m, caucusActivity: map };
  });

  await db.insert(auditLog).values({
    eventType: "caucus.legislative_recommendation",
    actorAccountId: opts.accountId,
    targetEntity: "faction",
    targetId: opts.factionId,
    payload: { ...rec },
  });

  return { ok: true as const, recommendation: rec };
}

export async function getCaucusActivity(
  db: Database,
  factionId: string,
): Promise<CaucusActivityState> {
  const [ws] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  return readMap(ws?.metadata)[factionId] ?? {};
}

/**
 * Soft ballot bias for NPC caucus members (−0.18…0.18).
 * Platform alignment + optional explicit bill recommendation.
 */
export async function loadCaucusBallotBias(
  db: Database,
  opts: {
    politicianId: string;
    billId: string;
    provisionIssueLean?: Record<string, number>;
  },
): Promise<number> {
  const [mem] = await db
    .select({
      factionId: partyMemberships.factionId,
      partyId: partyMemberships.partyId,
    })
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.politicianId, opts.politicianId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);
  if (!mem?.factionId) return 0;

  let bias = 0;
  const activity = await getCaucusActivity(db, mem.factionId);
  const rec = activity.legislativeRec;
  if (rec?.billId === opts.billId) {
    if (rec.stance === "support") bias += 0.14;
    else if (rec.stance === "oppose") bias -= 0.14;
  }

  const platform = await getFactionPlatform(db, mem.factionId);
  if (platform.length && opts.provisionIssueLean) {
    let sum = 0;
    let n = 0;
    for (const row of platform) {
      const lean = opts.provisionIssueLean[row.issueId];
      if (typeof lean !== "number") continue;
      // Same-sign agreement on −1…1 axes → positive bias toward yes
      sum += row.position * lean;
      n += 1;
    }
    if (n > 0) bias += (sum / n) * 0.1;
  }

  return Math.max(-0.18, Math.min(0.18, bias));
}

/** NPC caucus officers publish a soft recommendation from active bills. */
export async function runNpcCaucusTickPass(
  db: Database,
  opts?: { limit?: number },
): Promise<{ recommendations: number }> {
  const limit = opts?.limit ?? 4;
  const factions = await db.select().from(partyFactions).limit(20);
  let recommendations = 0;
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { recommendations: 0 };

  const openBills = await db
    .select({ id: bills.id, introducedBy: bills.introducedBy, status: bills.status })
    .from(bills)
    .where(eq(bills.status, "introduced"))
    .limit(12);

  for (const faction of factions) {
    if (recommendations >= limit) break;
    const officers = await db
      .select({
        politicianId: partyMemberships.politicianId,
        role: partyMemberships.role,
        isNpc: politicians.isNpc,
      })
      .from(partyMemberships)
      .innerJoin(politicians, eq(politicians.id, partyMemberships.politicianId))
      .where(
        and(
          eq(partyMemberships.partyId, faction.partyId),
          eq(partyMemberships.factionId, faction.id),
          isNull(partyMemberships.leftAt),
          eq(politicians.isNpc, true),
        ),
      )
      .limit(8);
    const officer = officers.find((o) => {
      const r = (o.role ?? "").toLowerCase();
      return (
        r.includes("leader") ||
        r === "whip" ||
        r.includes("caucus") ||
        r.includes("faction") ||
        r === "spokesperson"
      );
    });
    if (!officer || !openBills[0]) continue;

    const existing = await getCaucusActivity(db, faction.id);
    if (existing.legislativeRec?.billId === openBills[0].id) continue;

    const platform = await getFactionPlatform(db, faction.id);
    const stance: "support" | "oppose" | "watch" =
      platform.length >= 2 ? "support" : platform.length === 1 ? "watch" : "watch";

    await updateWorldMetadata(db, (m) => {
      const map = readMap(m);
      map[faction.id] = {
        ...(map[faction.id] ?? {}),
        legislativeRec: {
          billId: openBills[recommendations % openBills.length]!.id,
          stance,
          note: "Autonomous caucus attention",
          setBy: officer.politicianId,
          tick: Number(ws.tickIndex),
        },
        updatedAt: new Date().toISOString(),
      };
      return { ...m, caucusActivity: map };
    });
    recommendations += 1;
  }

  return { recommendations };
}
