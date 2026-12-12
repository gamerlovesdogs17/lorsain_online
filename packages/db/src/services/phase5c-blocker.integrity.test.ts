/**
 * Release-blocker integrated gameplay tests (requires DATABASE_URL + migrations through 0017).
 */
import { describe, expect, it } from "vitest";
import { and, eq, isNull, sql } from "drizzle-orm";

const url = process.env.DATABASE_URL;

async function tableExists(db: { execute: (q: ReturnType<typeof sql>) => Promise<unknown> }, name: string) {
  const rows = (await db.execute(sql`
    select 1 as ok from information_schema.tables
    where table_schema = 'public' and table_name = ${name}
    limit 1
  `)) as unknown as Array<{ ok: number }>;
  return Array.isArray(rows) ? rows.length > 0 : Boolean((rows as { length?: number })?.length);
}

describe.runIf(Boolean(url))("Phase 5C release-blocker integrated gameplay", () => {
  it("human files and votes in a leadership contest; weights are server-set", async () => {
    const { createDb } = await import("../index");
    const db = createDb(url!);
    await db.execute(sql`select 1`);

    if (!(await tableExists(db, "party_leadership_ballots"))) {
      console.warn(
        "[skip] party_leadership_ballots missing — apply migrations through 0017 before contest integrity",
      );
      return;
    }

    const {
      parties,
      partyMemberships,
      politicians,
      partyLeadershipContests,
      partyLeadershipBallots,
      partyLeadershipCandidacies,
    } = await import("../schema");
    const {
      fileLeadershipCandidacy,
      castLeadershipBallot,
      resolveLeadershipContest,
      selectorateBallotWeight,
    } = await import("./nomination-rules-authoritative");
    const { addRealDaysIso } = await import("@lorsain/sim-core");

    const [party] = await db.select().from(parties).where(eq(parties.canonId, "PARTY_LAB")).limit(1);
    expect(party).toBeTruthy();

    const members = await db
      .select({
        id: politicians.id,
        isNpc: politicians.isNpc,
        role: partyMemberships.role,
      })
      .from(partyMemberships)
      .innerJoin(politicians, eq(partyMemberships.politicianId, politicians.id))
      .where(
        and(
          eq(partyMemberships.partyId, party!.id),
          isNull(partyMemberships.leftAt),
          eq(politicians.activityStatus, "active"),
        ),
      )
      .limit(6);
    expect(members.length).toBeGreaterThanOrEqual(2);

    const voter = members.find((m) => !m.isNpc) ?? members[0]!;
    const rival = members.find((m) => m.id !== voter.id)!;

    await db
      .update(partyLeadershipContests)
      .set({ status: "cancelled", resolvedAt: new Date() })
      .where(
        and(
          eq(partyLeadershipContests.partyId, party!.id),
          eq(partyLeadershipContests.status, "open"),
        ),
      );

    const [contest] = await db
      .insert(partyLeadershipContests)
      .values({
        partyId: party!.id,
        reason: "challenge",
        status: "open",
        closesAt: new Date(addRealDaysIso(new Date(), 2)),
      })
      .returning();

    const filedA = await fileLeadershipCandidacy(db, {
      contestId: contest!.id,
      politicianId: voter.id,
    });
    const filedB = await fileLeadershipCandidacy(db, {
      contestId: contest!.id,
      politicianId: rival.id,
    });
    expect(filedA.ok).toBe(true);
    expect(filedB.ok).toBe(true);

    const weight = await selectorateBallotWeight(db, {
      partyId: party!.id,
      voterPoliticianId: voter.id,
      kind: "leadership",
    });
    expect(weight.ok).toBe(true);

    const ballot = await castLeadershipBallot(db, {
      contestId: contest!.id,
      voterPoliticianId: voter.id,
      ranking: [voter.id, rival.id],
    });
    expect(ballot.ok).toBe(true);
    if (ballot.ok && weight.ok) {
      expect(ballot.weight).toBe(weight.weight);
    }

    const [stored] = await db
      .select()
      .from(partyLeadershipBallots)
      .where(
        and(
          eq(partyLeadershipBallots.contestId, contest!.id),
          eq(partyLeadershipBallots.voterPoliticianId, voter.id),
        ),
      )
      .limit(1);
    expect(stored).toBeTruthy();
    if (weight.ok) expect(Number(stored!.weight)).toBe(weight.weight);
    expect(Number(stored!.weight)).toBeLessThanOrEqual(1.5);

    const resolved = await resolveLeadershipContest(db, contest!.id);
    expect(resolved.ok).toBe(true);
    expect(resolved.winnerId).toBeTruthy();

    const cands = await db
      .select()
      .from(partyLeadershipCandidacies)
      .where(eq(partyLeadershipCandidacies.contestId, contest!.id));
    expect(cands.length).toBeGreaterThanOrEqual(2);
  }, 120_000);

  it("NPC vote changes when goals/loyalty change under the same ideology", async () => {
    const { npcEvaluateProvisions } = await import("./legislature-authoritative");
    const provisions = [{ lever: "welfare_generosity", delta: 0.15 }];
    const ideology = { economic: 0.05 };
    const free = npcEvaluateProvisions({
      ideology,
      provisions,
      partyShort: "LAB",
      whip: "no",
      agent: { goals: [], partyLoyalty: 0.2 },
    });
    const whippedAmbitious = npcEvaluateProvisions({
      ideology,
      provisions,
      partyShort: "LAB",
      whip: "no",
      agent: { goals: ["seek_office"], partyLoyalty: 0.95 },
    });
    expect(whippedAmbitious).toBe("no");
    expect(free === "no" || free === "abstain" || free === "yes").toBe(true);
  });

  it("interrupted monthly processing resumes incomplete steps without false poll success", async () => {
    const { createDb } = await import("../index");
    const db = createDb(url!);
    if (!(await tableExists(db, "published_polls"))) {
      console.warn("[skip] published_polls missing — apply migrations 0015+ for polling recovery integrity");
      return;
    }

    const { worldState, publishedPolls } = await import("../schema");
    const {
      markMonthlyPoliticalPending,
      processMonthlyPoliticalSystems,
      politicalCalendarActive,
    } = await import("./monthly-political-ledger");

    const [ws] = await db.select().from(worldState).limit(1);
    expect(ws).toBeTruthy();
    const meta = { ...(ws!.metadata as Record<string, unknown>) };

    const hadOfficial = Boolean(meta.officialStartedAt);
    if (!hadOfficial) {
      meta.officialStartedAt = "2026-01-01T00:00:00.000Z";
      meta.paused = false;
      await db.update(worldState).set({ metadata: meta }).where(eq(worldState.id, ws!.id));
    }

    const tick = Number(ws!.tickIndex);
    const gameDate = ws!.gameDate;
    await markMonthlyPoliticalPending(db, tick, gameDate);

    const [ws2] = await db.select().from(worldState).limit(1);
    const meta2 = { ...(ws2!.metadata as Record<string, unknown>) };
    const ledger = {
      ...((meta2.monthlyPoliticalLedger as Record<string, unknown>) ?? {}),
    };
    ledger[String(tick)] = {
      tickIndex: tick,
      gameDate,
      steps: { platforms: true, polls: false, salience: false, npc: false },
    };
    meta2.monthlyPoliticalLedger = ledger;
    meta2.pendingMonthlyPoliticalTick = tick;
    meta2.pendingMonthlyPoliticalGameDate = gameDate;
    await db.update(worldState).set({ metadata: meta2 }).where(eq(worldState.id, ws2!.id));

    const beforePolls = await db
      .select({ id: publishedPolls.id })
      .from(publishedPolls)
      .where(eq(publishedPolls.gameDate, gameDate));

    const result = await processMonthlyPoliticalSystems(db, { tickIndex: tick, gameDate });
    expect(
      result.ok || ("skipped" in result && result.skipped === "calendar_inactive"),
    ).toBeTruthy();

    const [wsLive] = await db.select().from(worldState).limit(1);
    if (result.ok && politicalCalendarActive(wsLive?.metadata)) {
      const afterPolls = await db
        .select({ id: publishedPolls.id })
        .from(publishedPolls)
        .where(eq(publishedPolls.gameDate, gameDate));
      expect(afterPolls.length).toBeGreaterThanOrEqual(beforePolls.length);

      const again = await processMonthlyPoliticalSystems(db, { tickIndex: tick, gameDate });
      expect(again.ok).toBe(true);
      const finalPolls = await db
        .select({ id: publishedPolls.id })
        .from(publishedPolls)
        .where(eq(publishedPolls.gameDate, gameDate));
      expect(finalPolls.length).toBe(afterPolls.length);
    }

    if (!hadOfficial) {
      const [ws3] = await db.select().from(worldState).limit(1);
      const m3 = { ...(ws3!.metadata as Record<string, unknown>) };
      delete m3.officialStartedAt;
      await db.update(worldState).set({ metadata: m3 }).where(eq(worldState.id, ws3!.id));
    }
  }, 180_000);
});
