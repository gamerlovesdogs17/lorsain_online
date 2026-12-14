/**
 * Seed a few competitive Assembly by-elections + candidacies for headless certification.
 * Isolated localhost DBs only.
 *
 *   DATABASE_URL=postgres://…/lorsain_phase9_sim pnpm exec tsx src/scripts/seed-competitive-cycle.ts
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import { createDb } from "../index";
import {
  candidacies,
  electionElectorates,
  elections,
  electionWindows,
  npcAgentGoals,
  npcAgentProfiles,
  offices,
  partyMemberships,
  politicians,
  worldState,
} from "../schema";
import { resolveSimulationNow } from "@lorsain/sim-core";
import { NATIONAL_ASSEMBLY_ELECTION_TYPE } from "../services/national-assembly-elections";
import { updateWorldMetadata } from "../services/world-metadata";

function assertLocal(url: string) {
  const u = url.toLowerCase();
  if (u.includes("render.com") || u.includes("amazonaws.com") || u.includes("neon.tech")) {
    console.error("Refusing cloud URL");
    process.exit(2);
  }
  if (!u.includes("127.0.0.1") && !u.includes("localhost")) {
    console.error("localhost only");
    process.exit(2);
  }
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL required");
    process.exit(1);
  }
  assertLocal(url);
  const db = createDb(url);
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) {
    console.error("no world");
    process.exit(1);
  }
  const now = resolveSimulationNow(ws.metadata);

  await updateWorldMetadata(db, (meta) => ({
    ...meta,
    paused: false,
    worldInitialized: true,
    officialStartedAt: meta.officialStartedAt ?? now.toISOString(),
  }));

  let [office] = await db
    .select()
    .from(offices)
    .where(eq(offices.officeType, "assembly_member"))
    .limit(1);
  if (!office) {
    [office] = await db
      .insert(offices)
      .values({
        name: "Member of the National Assembly",
        officeType: "assembly_member",
        jurisdiction: "national",
        isElected: true,
        termLengthMonths: 48,
      })
      .returning();
  }

  const npcs = await db
    .select({
      id: politicians.id,
      home: politicians.homeConstituencyId,
      partyId: partyMemberships.partyId,
    })
    .from(politicians)
    .innerJoin(
      partyMemberships,
      and(
        eq(partyMemberships.politicianId, politicians.id),
        isNull(partyMemberships.leftAt),
      ),
    )
    .where(and(eq(politicians.isNpc, true), eq(politicians.activityStatus, "active")))
    .limit(120);

  const byConst = new Map<string, typeof npcs>();
  for (const n of npcs) {
    if (!n.home) continue;
    const list = byConst.get(n.home) ?? [];
    list.push(n);
    byConst.set(n.home, list);
  }

  const competitive = [...byConst.entries()]
    .filter(([, list]) => new Set(list.map((x) => x.partyId)).size >= 2)
    .slice(0, 3);

  const created: string[] = [];
  for (const [constituencyId, list] of competitive) {
    const [el] = await db
      .insert(elections)
      .values({
        officeId: office!.id,
        electionType: NATIONAL_ASSEMBLY_ELECTION_TYPE,
        constituencyId,
        scheduledAt: now,
        status: "campaign",
        simSeed: Math.abs(constituencyId.split("").reduce((a, c) => a + c.charCodeAt(0), 0)) % 1_000_000,
        resultSummary: { phase9Cert: true, seats: 1 },
      })
      .returning();

    // Short windows so a few processing ticks (injected clock) can close the race.
    const fast = process.env.PHASE9_CERT_FAST !== "0";
    const campaignHours = fast ? 2 : 14 * 24;
    const voteHours = fast ? 4 : 21 * 24;
    await db.insert(electionWindows).values({
      electionId: el!.id,
      filingOpensAt: new Date(now.getTime() - 3_600_000),
      filingClosesAt: new Date(now.getTime() + 1_800_000),
      campaignOpensAt: new Date(now.getTime() - 1_800_000),
      campaignClosesAt: new Date(now.getTime() + campaignHours * 3_600_000),
      votingOpensAt: new Date(now.getTime() + campaignHours * 3_600_000),
      votingClosesAt: new Date(now.getTime() + voteHours * 3_600_000),
      title: `Phase9 cert — ${constituencyId}`,
      seats: 1,
    });

    await db.insert(electionElectorates).values({
      electionId: el!.id,
      constituencyId,
      hiddenState: { seed: el!.simSeed ?? 1, salience: 0.55, support: {} },
    });

    const picked: typeof list = [];
    const seenParty = new Set<string>();
    for (const n of list) {
      if (seenParty.has(n.partyId)) continue;
      seenParty.add(n.partyId);
      picked.push(n);
      if (picked.length >= 3) break;
    }

    for (const n of picked) {
      await db
        .insert(npcAgentProfiles)
        .values({ politicianId: n.id, ambition: "0.72", partyLoyalty: "0.58" })
        .onConflictDoNothing();
      await db.insert(npcAgentGoals).values({
        politicianId: n.id,
        goalType: "seek_assembly",
        status: "active",
        priority: "0.8",
      });
      await db.insert(candidacies).values({
        electionId: el!.id,
        politicianId: n.id,
        partyId: n.partyId,
      });
    }

    created.push(el!.id);
  }

  const [openN] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(elections)
    .where(sql`${elections.status} in ('filing','campaign','voting','scheduled','open')`);
  const [candN] = await db.select({ n: sql<number>`count(*)::int` }).from(candidacies);

  console.log(
    JSON.stringify(
      {
        ok: true,
        createdElections: created,
        openishElections: Number(openN?.n ?? 0),
        candidacies: Number(candN?.n ?? 0),
        simNow: now.toISOString(),
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
