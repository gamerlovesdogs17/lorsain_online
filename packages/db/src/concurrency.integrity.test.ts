/**
 * Concurrency certification against live PostgreSQL with separate connections.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { createDb } from "./index";
import { politicianActionAllowances, worldState } from "./schema";
import { resolveElectionAuthoritative } from "./services/resolve-election";
import { elections, electionWindows, electionElectorates, candidacies, offices, politicians } from "./schema";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("concurrency (separate connections)", () => {
  beforeAll(async () => {
    const db = createDb(url!);
    await db.execute(sql`select 1`);
  });

  it("two connections racing the same election resolve at most once", async () => {
    const dbA = createDb(url!);
    const dbB = createDb(url!);

    let office = (
      await dbA.select().from(offices).where(eq(offices.officeType, "assembly_member")).limit(1)
    )[0];
    if (!office) {
      [office] = await dbA
        .insert(offices)
        .values({
          name: "Member of the National Assembly",
          officeType: "assembly_member",
          jurisdiction: "national",
          isElected: true,
        })
        .returning();
    }
    const pols = await dbA.select().from(politicians).where(sql`is_npc = true`).limit(2);
    const past = new Date(Date.now() - 60_000);
    const [el] = await dbA
      .insert(elections)
      .values({
        officeId: office!.id,
        electionType: "assembly_stv_constituency",
        constituencyId: "C047",
        scheduledAt: past,
        status: "awaiting_count",
        simSeed: 99,
      })
      .returning();
    await dbA.insert(electionWindows).values({
      electionId: el!.id,
      filingOpensAt: past,
      filingClosesAt: past,
      campaignOpensAt: past,
      campaignClosesAt: past,
      votingOpensAt: past,
      votingClosesAt: past,
      title: "Concurrency race",
      seats: 1,
    });
    await dbA.insert(electionElectorates).values({
      electionId: el!.id,
      constituencyId: "C047",
      hiddenState: {
        seed: 99,
        salience: 0.5,
        support: { [pols[0]!.id]: 0.6, [pols[1]!.id]: 0.4 },
      },
    });
    for (const p of pols) {
      await dbA.insert(candidacies).values({ electionId: el!.id, politicianId: p.id });
    }

    const [a, b] = await Promise.all([
      resolveElectionAuthoritative(dbA, el!.id, "conn-a"),
      resolveElectionAuthoritative(dbB, el!.id, "conn-b"),
    ]);

    const electedSuccesses = [a, b].filter((r) => r.ok && (r.elected?.length ?? 0) > 0);
    expect(electedSuccesses.length).toBe(1);

    const final = (await dbA.select().from(elections).where(eq(elections.id, el!.id)).limit(1))[0]!;
    expect(final.status).toBe("resolved");
    expect(final.resolvedAt).toBeTruthy();
  });

  it("atomic action spend cannot exceed grant under parallel updates", async () => {
    const dbA = createDb(url!);
    const dbB = createDb(url!);
    const pol = (await dbA.select().from(politicians).where(sql`is_npc = true`).limit(1))[0]!;
    const ws = (await dbA.select().from(worldState).limit(1))[0]!;
    const tick = ws.tickIndex;

    await dbA
      .delete(politicianActionAllowances)
      .where(
        and(
          eq(politicianActionAllowances.politicianId, pol.id),
          eq(politicianActionAllowances.tickIndex, tick),
        ),
      );
    const [row] = await dbA
      .insert(politicianActionAllowances)
      .values({ politicianId: pol.id, tickIndex: tick, granted: 3, spent: 0 })
      .returning();

    const spend = async (db: ReturnType<typeof createDb>) => {
      const updated = await db
        .update(politicianActionAllowances)
        .set({ spent: sql`${politicianActionAllowances.spent} + 1` })
        .where(
          and(
            eq(politicianActionAllowances.id, row!.id),
            sql`${politicianActionAllowances.spent} + 1 <= ${politicianActionAllowances.granted}`,
          ),
        )
        .returning({ spent: politicianActionAllowances.spent });
      return updated[0] ? 1 : 0;
    };

    const attempts = await Promise.all([
      spend(dbA),
      spend(dbB),
      spend(dbA),
      spend(dbB),
      spend(dbA),
      spend(dbB),
    ]);
    const succeeded = attempts.reduce<number>((a, b) => a + b, 0);
    expect(succeeded).toBe(3);

    const final = (
      await dbA.select().from(politicianActionAllowances).where(eq(politicianActionAllowances.id, row!.id))
    )[0]!;
    expect(final.spent).toBe(3);
  });
});
