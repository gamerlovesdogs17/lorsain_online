/**
 * Phase 3 executive integrity — requires DATABASE_URL.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { and, eq, isNull, sql } from "drizzle-orm";
import { createDb } from "../index";
import {
  assemblySeats,
  cabinetAppointments,
  courtNominations,
  elections,
  institutionalVotes,
  presidentialTerms,
  politicians,
} from "../schema";
import { getPresidentId } from "./legislature-authoritative";
import { resolveElectionAuthoritative } from "./resolve-election";
import {
  applyDuePresidentialAssumptions,
  appointMinister,
  assumeActingPresidency,
  createPresidentialElection,
  dismissMinister,
  ensureDefaultPortfolios,
  nominateCourtJustice,
  confirmCourtNomination,
  proposeCoalition,
  ratifyCoalition,
  addProgrammeItem,
  tableMinisterialCensure,
  castInstitutionalBallot,
  resolveInstitutionalVote,
  npcIntroducePriorityBill,
  pickNpcLegislativeInitiator,
  assertPresidentialEligibility,
} from "./executive-authoritative";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("Phase 3/4 executive integrity", () => {
  const db = createDb(url!);

  beforeAll(async () => {
    await db.execute(sql`select 1`);
    await ensureDefaultPortfolios(db);
  });

  async function eligibleNpcIds(n: number) {
    const rows = await db.execute(sql`
      select p.id from politicians p
      where p.is_npc = true
        and not exists (
          select 1 from presidential_terms t
          where t.politician_id = p.id and t.election_id is not null
        )
      order by p.id
      limit ${n}
    `);
    return [...(rows as unknown as Array<{ id: string }>)].map((r) => r.id);
  }

  it("resolves a national presidential RCV election and records a term with Jan 20 assumption", async () => {
    const ids = await eligibleNpcIds(3);
    expect(ids.length).toBeGreaterThanOrEqual(2);

    const created = await createPresidentialElection(db, {
      candidatePoliticianIds: [ids[0]!, ids[1]!],
      favorFirst: true,
      simSeed: 901,
      title: `P3 RCV ${Date.now()}`,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const result = await resolveElectionAuthoritative(db, created.electionId, "p3-worker");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.elected).toHaveLength(1);

    const terms = await db
      .select()
      .from(presidentialTerms)
      .where(eq(presidentialTerms.electionId, created.electionId));
    expect(terms).toHaveLength(1);
    expect(terms[0]!.politicianId).toBe(result.elected[0]);
    expect(terms[0]!.assumedGameDate).toMatch(/^\d{4}-01-20$/);
    // Assumption is deferred until in-game calendar reaches Jan 20
    expect(terms[0]!.assumedAt).toBeNull();
  });

  it("President appoints and dismisses ministers; censure vacates portfolio", async () => {
    const presidentId = await getPresidentId(db);
    expect(presidentId).toBeTruthy();
    const npcs = await db
      .select()
      .from(politicians)
      .where(eq(politicians.isNpc, true))
      .limit(5);
    const appointee = npcs.find((p) => p.id !== presidentId)!;

    const appt = await appointMinister(db, {
      actorPoliticianId: presidentId!,
      portfolioId: "finance",
      appointeeId: appointee.id,
    });
    expect(appt.ok).toBe(true);

    const live = await db
      .select()
      .from(cabinetAppointments)
      .where(eq(cabinetAppointments.portfolioId, "finance"));
    expect(live.some((r) => !r.vacatedAt && r.politicianId === appointee.id)).toBe(true);

    const tableBy = (await pickNpcLegislativeInitiator(db)) ?? appointee.id;
    // Keep the vote open while casting — openHours≈0 caused ballots to be rejected mid-loop,
    // after which NPC fill-in often fails absolute majority (not fixture pollution).
    const censure = await tableMinisterialCensure(db, {
      tabledBy: tableBy,
      targetPoliticianId: appointee.id,
      rationale: "P4 ballot censure fixture — deterministic yes majority",
      openHours: 2,
    });
    expect(censure.ok).toBe(true);
    if (!censure.ok) return;
    expect(censure.voteId).toBeTruthy();

    const seats = await db
      .select({ politicianId: assemblySeats.politicianId })
      .from(assemblySeats)
      .where(and(isNull(assemblySeats.vacatedAt), sql`${assemblySeats.politicianId} is not null`))
      .limit(220);
    expect(seats.length).toBeGreaterThanOrEqual(211);

    let yesCast = 0;
    for (const s of seats) {
      if (!s.politicianId) continue;
      const cast = await castInstitutionalBallot(db, {
        voteId: censure.voteId!,
        politicianId: s.politicianId,
        vote: "yes",
      });
      if (cast.ok) yesCast += 1;
    }
    expect(yesCast).toBeGreaterThanOrEqual(211);

    await db
      .update(institutionalVotes)
      .set({ closesAt: new Date(Date.now() - 1000) })
      .where(eq(institutionalVotes.id, censure.voteId!));

    const resolved = await resolveInstitutionalVote(db, censure.voteId!);
    expect(resolved.ok).toBe(true);
    if (resolved.ok && "passed" in resolved) expect(resolved.passed).toBe(true);

    const after = await db
      .select()
      .from(cabinetAppointments)
      .where(
        sql`${cabinetAppointments.portfolioId} = 'finance' and ${cabinetAppointments.vacatedAt} is null`,
      );
    expect(after).toHaveLength(0);

    // Re-appoint then presidential dismissal
    const appt2 = await appointMinister(db, {
      actorPoliticianId: presidentId!,
      portfolioId: "finance",
      appointeeId: appointee.id,
    });
    expect(appt2.ok).toBe(true);
    const dismissed = await dismissMinister(db, {
      actorPoliticianId: presidentId!,
      portfolioId: "finance",
    });
    expect(dismissed.ok).toBe(true);
  });

  it("failed censure leaves the minister in post", async () => {
    const presidentId = await getPresidentId(db);
    expect(presidentId).toBeTruthy();
    const npcs = await db
      .select()
      .from(politicians)
      .where(eq(politicians.isNpc, true))
      .limit(8);
    const appointee = npcs.find((p) => p.id !== presidentId)!;
    const tableBy = (await pickNpcLegislativeInitiator(db))!;
    expect(tableBy).toBeTruthy();

    const appt = await appointMinister(db, {
      actorPoliticianId: presidentId!,
      portfolioId: "interior",
      appointeeId: appointee.id,
    });
    expect(appt.ok).toBe(true);

    const censure = await tableMinisterialCensure(db, {
      tabledBy: tableBy,
      targetPoliticianId: appointee.id,
      rationale: "P4 failed censure fixture — deterministic no majority",
      openHours: 2,
    });
    expect(censure.ok).toBe(true);
    if (!censure.ok) return;

    const seats = await db
      .select({ politicianId: assemblySeats.politicianId })
      .from(assemblySeats)
      .where(and(isNull(assemblySeats.vacatedAt), sql`${assemblySeats.politicianId} is not null`))
      .limit(220);
    expect(seats.length).toBeGreaterThanOrEqual(211);

    let noCast = 0;
    for (const s of seats) {
      if (!s.politicianId) continue;
      const cast = await castInstitutionalBallot(db, {
        voteId: censure.voteId!,
        politicianId: s.politicianId,
        vote: "no",
      });
      if (cast.ok) noCast += 1;
    }
    expect(noCast).toBeGreaterThanOrEqual(211);

    await db
      .update(institutionalVotes)
      .set({ closesAt: new Date(Date.now() - 1000) })
      .where(eq(institutionalVotes.id, censure.voteId!));

    const resolved = await resolveInstitutionalVote(db, censure.voteId!);
    expect(resolved.ok).toBe(true);
    if (resolved.ok && "passed" in resolved) expect(resolved.passed).toBe(false);

    const stillLive = await db
      .select()
      .from(cabinetAppointments)
      .where(
        and(
          eq(cabinetAppointments.portfolioId, "interior"),
          isNull(cabinetAppointments.vacatedAt),
          eq(cabinetAppointments.politicianId, appointee.id),
        ),
      );
    expect(stillLive.length).toBe(1);

    await dismissMinister(db, {
      actorPoliticianId: presidentId!,
      portfolioId: "interior",
    });
  });

  it("supports acting presidency, coalitions, programme, Court nomination, NPC bill initiation", async () => {
    const presidentId = await getPresidentId(db);
    expect(presidentId).toBeTruthy();
    const npcs = await db
      .select()
      .from(politicians)
      .where(eq(politicians.isNpc, true))
      .limit(8);
    const successor = npcs.find((p) => p.id !== presidentId)!;

    const acting = await assumeActingPresidency(db, {
      successorId: successor.id,
      reason: "resignation",
      forPoliticianId: presidentId,
    });
    expect(acting.ok).toBe(true);
    expect(await getPresidentId(db)).toBe(successor.id);

    const coal = await proposeCoalition(db, {
      proposedBy: successor.id,
      title: "Supply and confidence understanding",
      partyIds: ["lab", "grn"],
      body: "Legislative cooperation — not investiture.",
    });
    expect(coal.ok).toBe(true);
    if (coal.ok) {
      const rat = await ratifyCoalition(db, coal.agreement!.id);
      expect(rat.ok).toBe(true);
    }

    const prog = await addProgrammeItem(db, {
      actorPoliticianId: successor.id,
      title: "Housing security bill",
      notes: "Government programme item",
    });
    expect(prog.ok).toBe(true);

    const nominee = npcs.find((p) => p.id !== successor.id)!;
    const nom = await nominateCourtJustice(db, {
      actorPoliticianId: successor.id,
      nomineeId: nominee.id,
      openHours: 0.0001,
    });
    expect(nom.ok).toBe(true);
    if (nom.ok) {
      expect(nom.voteId).toBeTruthy();
      await db
        .update(institutionalVotes)
        .set({ closesAt: new Date(Date.now() - 1000) })
        .where(eq(institutionalVotes.id, nom.voteId!));
      const conf = await confirmCourtNomination(db, {
        nominationId: nom.nomination!.id,
      });
      expect(conf.ok).toBe(true);
      const row = await db
        .select()
        .from(courtNominations)
        .where(eq(courtNominations.id, nom.nomination!.id));
      expect(["confirmed", "rejected"]).toContain(row[0]?.status);
    }

    const initiator = await pickNpcLegislativeInitiator(db);
    expect(initiator).toBeTruthy();
    // Keep autonomous docket under the production cap (10) before scripted intro.
    const openRows = await db.execute(sql`
      select id from bills
      where status not in ('enacted','failed','withdrawn')
      order by introduced_at asc nulls first
    `);
    const openList = [...(openRows as unknown as Array<{ id: string }>)];
    for (const row of openList.slice(0, Math.max(0, openList.length - 4))) {
      await db.execute(sql`update bills set status = 'withdrawn' where id = ${row.id}`);
    }
    const bill = await npcIntroducePriorityBill(db, {
      politicianId: initiator!,
      title: `NPC Priority Act ${Date.now()}`,
      forceProposal: true,
    });
    expect(bill.ok).toBe(true);
  });

  it("enforces presidential term limit eligibility", async () => {
    const [a] = await db
      .select()
      .from(politicians)
      .where(eq(politicians.isNpc, true))
      .orderBy(sql`id`)
      .offset(150)
      .limit(1);
    expect(a).toBeTruthy();

    const officeId = (
      await db
        .select({ officeId: elections.officeId })
        .from(elections)
        .where(eq(elections.electionType, "presidential_rcv"))
        .limit(1)
    )[0]?.officeId;

    for (let i = 0; i < 2; i++) {
      const [el] = await db
        .insert(elections)
        .values({
          officeId: officeId ?? null,
          electionType: "presidential_rcv",
          scheduledAt: new Date(),
          status: "resolved",
          resolvedAt: new Date(),
          simSeed: 6000 + i,
        })
        .returning();
      await db.insert(presidentialTerms).values({
        politicianId: a!.id,
        electionId: el!.id,
        termIndex: i + 1,
        electedAt: new Date(),
        assumedGameDate: `203${i}-01-20`,
        assumedAt: new Date(),
        endedAt: new Date(),
        endReason: "term_end",
      });
    }

    const after = await assertPresidentialEligibility(db, a!.id);
    expect(after.ok).toBe(false);
    if (!after.ok) expect(after.error).toMatch(/term limit/i);

    await applyDuePresidentialAssumptions(db, { gameDateIso: "2099-01-20" });
  });

  it("applies presidential assumption only when game date reaches January 20", async () => {
    const ids = await eligibleNpcIds(2);
    expect(ids.length).toBeGreaterThanOrEqual(2);

    const created = await createPresidentialElection(db, {
      candidatePoliticianIds: [ids[0]!, ids[1]!],
      favorFirst: true,
      simSeed: 1201,
      title: `P4 calendar ${Date.now()}`,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const result = await resolveElectionAuthoritative(db, created.electionId, "p4-cal");
    expect(result.ok).toBe(true);

    const terms = await db
      .select()
      .from(presidentialTerms)
      .where(eq(presidentialTerms.electionId, created.electionId));
    const assumedGameDate = terms[0]!.assumedGameDate!;
    expect(terms[0]!.assumedAt).toBeNull();

    const early = await applyDuePresidentialAssumptions(db, { gameDateIso: "2020-06-01" });
    expect(early.ok).toBe(true);
    if (early.ok) expect(early.applied).not.toContain(terms[0]!.id);

    const due = await applyDuePresidentialAssumptions(db, { gameDateIso: assumedGameDate });
    expect(due.ok).toBe(true);
    if (due.ok) expect(due.applied).toContain(terms[0]!.id);

    const after = await db
      .select()
      .from(presidentialTerms)
      .where(eq(presidentialTerms.id, terms[0]!.id));
    expect(after[0]!.assumedAt).toBeTruthy();
  });
});
