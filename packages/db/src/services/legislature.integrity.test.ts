import { describe, expect, it, beforeAll } from "vitest";
import { and, eq, isNull, sql } from "drizzle-orm";
import { createDb } from "../index";
import {
  assemblySeats,
  bills,
  legislativeBallots,
  legislativeVotes,
  policyEffectLedger,
  politicians,
  worldState,
} from "../schema";
import {
  introduceBill,
  openLegislativeVote,
  castLegislativeBallot,
  resolveLegislativeVote,
  presidentialReview,
  scheduleFloor,
  applyNpcBallots,
  npcPresidentialDecision,
  getPresidentId,
} from "./legislature-authoritative";
import { ABSOLUTE_MAJORITY, CONSTITUTIONAL_OVERRIDE_THRESHOLD } from "@lorsain/content/thresholds";
const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("legislature integrity", () => {
  const db = createDb(url!);

  beforeAll(async () => {
    await db.execute(sql`select 1`);
  });

  it("locks override at 280 and absolute majority at 211", () => {
    expect(CONSTITUTIONAL_OVERRIDE_THRESHOLD).toBe(280);
    expect(ABSOLUTE_MAJORITY).toBe(211);
  });

  it("rejects override before presidential return", async () => {
    const member = (
      await db
        .select({ id: politicians.id })
        .from(assemblySeats)
        .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
        .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
        .limit(1)
    )[0]!;

    const intro = await introduceBill(db, {
      politicianId: member.id,
      title: "Override Gate Act",
      provisions: [{ lever: "housing_support", delta: 0.1 }],
    });
    expect(intro.ok).toBe(true);
    if (!intro.ok) return;

    const blocked = await openLegislativeVote(db, {
      billId: intro.bill.id,
      purpose: "override",
      closesAt: new Date(Date.now() + 60_000),
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toMatch(/presidential return/i);
  });

  it("deterministic passage → return → override → exactly-once enactment", async () => {
    const members = await db
      .select({ id: politicians.id })
      .from(assemblySeats)
      .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
      .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
      .limit(5);
    expect(members.length).toBeGreaterThan(0);
    const sponsor = members[0]!;

    const intro = await introduceBill(db, {
      politicianId: sponsor.id,
      title: "Deterministic Override Lifecycle Act",
      summary: "Forced lifecycle fixture",
      body: "Narrative prose must not create policy effects.",
      provisions: [{ lever: "institutional_reform", delta: 0.35, note: "fixture" }],
    });
    expect(intro.ok).toBe(true);
    if (!intro.ok) throw new Error("introduce failed");

    await scheduleFloor(db, { billId: intro.bill.id });

    const opened = await openLegislativeVote(db, {
      billId: intro.bill.id,
      purpose: "passage",
      closesAt: new Date(Date.now() - 1000),
      thresholdKind: "absolute_majority",
    });
    expect(opened.ok).toBe(true);
    if (!opened.ok) throw new Error("open passage failed");
    expect(opened.vote.billVersion).toBeGreaterThanOrEqual(1);

    // Concurrent second open must fail
    const dup = await openLegislativeVote(db, {
      billId: intro.bill.id,
      purpose: "passage",
      closesAt: new Date(Date.now() - 1000),
    });
    expect(dup.ok).toBe(false);

    await applyNpcBallots(db, opened.vote.id);
    // Force absolute majority yes by updating enough ballots
    const ballots = await db
      .select()
      .from(legislativeBallots)
      .where(eq(legislativeBallots.voteId, opened.vote.id));
    let flipped = 0;
    for (const b of ballots) {
      if (flipped >= ABSOLUTE_MAJORITY) break;
      if (b.vote !== "yes") {
        await db
          .update(legislativeBallots)
          .set({ vote: "yes" })
          .where(eq(legislativeBallots.id, b.id));
        flipped += 1;
      } else {
        flipped += 1;
      }
    }
    // If still short, we needed more sitting members — assert we have enough
    const yesNow = (
      await db
        .select({ n: sql<number>`count(*)::int` })
        .from(legislativeBallots)
        .where(and(eq(legislativeBallots.voteId, opened.vote.id), eq(legislativeBallots.vote, "yes")))
    )[0]!.n;
    expect(yesNow).toBeGreaterThanOrEqual(ABSOLUTE_MAJORITY);

    const resolved = await resolveLegislativeVote(db, opened.vote.id);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) throw new Error("resolve passage failed");
    if (!("passed" in resolved)) throw new Error("expected passage outcome");
    expect(resolved.passed).toBe(true);

    const afterPassage = (await db.select().from(bills).where(eq(bills.id, intro.bill.id)).limit(1))[0]!;
    expect(afterPassage.status).toBe("passed_assembly");

    const returned = await presidentialReview(db, {
      billId: intro.bill.id,
      actorPoliticianId: null,
      decision: "return",
      note: "Fixture return",
      allowNpc: true,
    });
    expect(returned.ok).toBe(true);
    const afterReturn = (await db.select().from(bills).where(eq(bills.id, intro.bill.id)).limit(1))[0]!;
    expect(afterReturn.status).toBe("returned");

    const overrideOpen = await openLegislativeVote(db, {
      billId: intro.bill.id,
      purpose: "override",
      closesAt: new Date(Date.now() - 1000),
    });
    expect(overrideOpen.ok).toBe(true);
    if (!overrideOpen.ok) throw new Error("override open failed");
    expect(overrideOpen.vote.id).not.toBe(opened.vote.id);
    expect(overrideOpen.vote.thresholdKind).toBe("constitutional_override");
    expect(overrideOpen.vote.purpose).toBe("override");

    await applyNpcBallots(db, overrideOpen.vote.id);
    const ovBallots = await db
      .select()
      .from(legislativeBallots)
      .where(eq(legislativeBallots.voteId, overrideOpen.vote.id));
    let ovYes = 0;
    for (const b of ovBallots) {
      if (ovYes >= CONSTITUTIONAL_OVERRIDE_THRESHOLD) break;
      await db.update(legislativeBallots).set({ vote: "yes" }).where(eq(legislativeBallots.id, b.id));
      ovYes += 1;
    }
    const ovYesCount = (
      await db
        .select({ n: sql<number>`count(*)::int` })
        .from(legislativeBallots)
        .where(
          and(eq(legislativeBallots.voteId, overrideOpen.vote.id), eq(legislativeBallots.vote, "yes")),
        )
    )[0]!.n;
    expect(ovYesCount).toBeGreaterThanOrEqual(CONSTITUTIONAL_OVERRIDE_THRESHOLD);

    const ovResolved = await resolveLegislativeVote(db, overrideOpen.vote.id);
    expect(ovResolved.ok).toBe(true);
    if (!ovResolved.ok) throw new Error("override resolve failed");
    if (!("passed" in ovResolved)) throw new Error("expected override outcome");
    expect(ovResolved.passed).toBe(true);

    const enacted = (await db.select().from(bills).where(eq(bills.id, intro.bill.id)).limit(1))[0]!;
    expect(enacted.status).toBe("enacted");

    const ledger = await db
      .select()
      .from(policyEffectLedger)
      .where(eq(policyEffectLedger.billId, intro.bill.id));
    expect(ledger.length).toBeGreaterThanOrEqual(1);

    // Second enactment path must not duplicate ledger
    const before = ledger.length;
    await presidentialReview(db, {
      billId: intro.bill.id,
      actorPoliticianId: null,
      decision: "sign",
      allowNpc: true,
    }).catch(() => null);
    const ledger2 = await db
      .select()
      .from(policyEffectLedger)
      .where(eq(policyEffectLedger.billId, intro.bill.id));
    expect(ledger2.length).toBe(before);

    const ws = (await db.select().from(worldState).limit(1))[0]!;
    const policy = (ws.metadata as { policyState?: Record<string, number> })?.policyState ?? {};
    expect(policy.institutional_reform).toBeGreaterThan(0);
  }, 180_000);

  it("enacting a catalogue bill updates operative /laws options", async () => {
    const member = (
      await db
        .select({ id: politicians.id })
        .from(assemblySeats)
        .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
        .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
        .limit(1)
    )[0]!;

    const intro = await introduceBill(db, {
      politicianId: member.id,
      title: "Living Wage Operative Act",
      provisions: [
        {
          provisionId: "PROV_MINIMUM_WAGE",
          optionId: "living_wage_floor",
          issueId: "ISS_LABOR",
          direction: 0.9,
          magnitude: 0.7,
          fiscalImpact: 0.1,
          label: "22 per hour living-wage floor",
        },
      ],
    });
    expect(intro.ok).toBe(true);
    if (!intro.ok) return;

    // Skip floor vote noise: jump to presidential review gate.
    await db
      .update(bills)
      .set({ status: "passed_assembly" })
      .where(eq(bills.id, intro.bill.id));

    const signed = await presidentialReview(db, {
      billId: intro.bill.id,
      actorPoliticianId: null,
      decision: "sign",
      allowNpc: true,
    });
    expect(signed.ok).toBe(true);

    const ws = (await db.select().from(worldState).limit(1))[0]!;
    const meta = ws.metadata as {
      currentProvisionOptions?: Record<string, string>;
    };
    expect(meta.currentProvisionOptions?.PROV_MINIMUM_WAGE).toBe("living_wage_floor");
  }, 120_000);

  it("failed passage leaves bill failed without policy effects", async () => {
    const member = (
      await db
        .select({ id: politicians.id })
        .from(assemblySeats)
        .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
        .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
        .limit(1)
    )[0]!;

    const intro = await introduceBill(db, {
      politicianId: member.id,
      title: "Failed Passage Fixture Act",
      provisions: [{ lever: "defense_spending", delta: 0.1 }],
    });
    expect(intro.ok).toBe(true);
    if (!intro.ok) return;
    await scheduleFloor(db, { billId: intro.bill.id });
    const opened = await openLegislativeVote(db, {
      billId: intro.bill.id,
      purpose: "passage",
      closesAt: new Date(Date.now() - 1000),
    });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    await applyNpcBallots(db, opened.vote.id);
    // Force all no
    await db
      .update(legislativeBallots)
      .set({ vote: "no" })
      .where(eq(legislativeBallots.voteId, opened.vote.id));

    const resolved = await resolveLegislativeVote(db, opened.vote.id);
    expect(resolved.ok).toBe(true);
    if (resolved.ok && "passed" in resolved) expect(resolved.passed).toBe(false);

    const bill = (await db.select().from(bills).where(eq(bills.id, intro.bill.id)).limit(1))[0]!;
    expect(bill.status).toBe("failed");
    const ledger = await db
      .select()
      .from(policyEffectLedger)
      .where(eq(policyEffectLedger.billId, intro.bill.id));
    expect(ledger).toHaveLength(0);
  }, 120_000);

  it("concurrent presidential sign/return yields exactly one outcome", async () => {
    const member = (
      await db
        .select({ id: politicians.id })
        .from(assemblySeats)
        .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
        .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
        .limit(1)
    )[0]!;

    const intro = await introduceBill(db, {
      politicianId: member.id,
      title: "Concurrent Presidential Race Act",
      provisions: [{ lever: "tax_progressivity", delta: 0.12 }],
    });
    expect(intro.ok).toBe(true);
    if (!intro.ok) return;
    await scheduleFloor(db, { billId: intro.bill.id });
    const opened = await openLegislativeVote(db, {
      billId: intro.bill.id,
      purpose: "passage",
      closesAt: new Date(Date.now() - 1000),
    });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    await applyNpcBallots(db, opened.vote.id);
    await db
      .update(legislativeBallots)
      .set({ vote: "yes" })
      .where(eq(legislativeBallots.voteId, opened.vote.id));
    const resolved = await resolveLegislativeVote(db, opened.vote.id);
    expect(resolved.ok).toBe(true);
    if (resolved.ok && "passed" in resolved) expect(resolved.passed).toBe(true);

    const presidentId = await getPresidentId(db);
    expect(presidentId).toBeTruthy();

    const [a, b] = await Promise.all([
      presidentialReview(db, {
        billId: intro.bill.id,
        actorPoliticianId: presidentId,
        decision: "sign",
      }),
      presidentialReview(db, {
        billId: intro.bill.id,
        actorPoliticianId: presidentId,
        decision: "return",
        note: "Concurrent race return",
      }),
    ]);
    const successes = [a, b].filter((r) => r.ok);
    expect(successes).toHaveLength(1);

    const bill = (await db.select().from(bills).where(eq(bills.id, intro.bill.id)).limit(1))[0]!;
    expect(["enacted", "returned"]).toContain(bill.status);
    if (bill.status === "enacted") {
      const ledger = await db
        .select()
        .from(policyEffectLedger)
        .where(eq(policyEffectLedger.billId, intro.bill.id));
      expect(ledger.length).toBeGreaterThanOrEqual(1);
    }
  }, 120_000);

  it("NPC presidential decision refuses a human-controlled President", async () => {
    const { assumeActingPresidency } = await import("./executive-authoritative");

    // Establish a known NPC president without flipping is_npc on anyone.
    const npcCandidate = (
      await db
        .select()
        .from(politicians)
        .where(eq(politicians.isNpc, true))
        .orderBy(sql`id`)
        .limit(1)
    )[0];
    expect(npcCandidate).toBeTruthy();
    const ensureNpc = await assumeActingPresidency(db, {
      successorId: npcCandidate!.id,
      reason: "integrity_ensure_npc_president",
      forPoliticianId: null,
    });
    expect(ensureNpc.ok).toBe(true);
    const npcPresidentId = npcCandidate!.id;
    expect(await getPresidentId(db)).toBe(npcPresidentId);

    const human = (
      await db
        .select()
        .from(politicians)
        .where(and(eq(politicians.isNpc, false), sql`id <> ${npcPresidentId}`))
        .limit(1)
    )[0];
    expect(human).toBeTruthy();

    const acting = await assumeActingPresidency(db, {
      successorId: human!.id,
      reason: "integrity_human_president_gate",
      forPoliticianId: npcPresidentId,
    });
    expect(acting.ok).toBe(true);
    expect(await getPresidentId(db)).toBe(human!.id);

    try {
      const member = (
        await db
          .select({ id: politicians.id })
          .from(assemblySeats)
          .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
          .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
          .limit(1)
      )[0]!;
      const intro = await introduceBill(db, {
        politicianId: member.id,
        title: "Human President Gate Act",
        provisions: [{ lever: "welfare_generosity", delta: 0.05 }],
      });
      expect(intro.ok).toBe(true);
      if (!intro.ok) return;
      await scheduleFloor(db, { billId: intro.bill.id });
      const opened = await openLegislativeVote(db, {
        billId: intro.bill.id,
        purpose: "passage",
        closesAt: new Date(Date.now() - 1000),
      });
      expect(opened.ok).toBe(true);
      if (!opened.ok) return;
      await applyNpcBallots(db, opened.vote.id);
      await db
        .update(legislativeBallots)
        .set({ vote: "yes" })
        .where(eq(legislativeBallots.voteId, opened.vote.id));
      await resolveLegislativeVote(db, opened.vote.id);

      const npc = await npcPresidentialDecision(db, intro.bill.id);
      expect(npc.ok).toBe(false);
      if (!npc.ok) expect(npc.error).toMatch(/human-controlled/i);
    } finally {
      const restore = await assumeActingPresidency(db, {
        successorId: npcPresidentId,
        reason: "integrity_restore_npc_president",
        forPoliticianId: null,
      });
      expect(restore.ok).toBe(true);
      expect(await getPresidentId(db)).toBe(npcPresidentId);
      const restored = (
        await db.select().from(politicians).where(eq(politicians.id, npcPresidentId)).limit(1)
      )[0]!;
      expect(restored.isNpc).toBe(true);
    }
  }, 120_000);

  it("NPC presidential decision may act when the sitting President is an NPC", async () => {
    const { assumeActingPresidency } = await import("./executive-authoritative");
    const npcCandidate = (
      await db
        .select()
        .from(politicians)
        .where(eq(politicians.isNpc, true))
        .orderBy(sql`id`)
        .limit(1)
    )[0];
    expect(npcCandidate).toBeTruthy();
    const ensureNpc = await assumeActingPresidency(db, {
      successorId: npcCandidate!.id,
      reason: "integrity_npc_president_action_setup",
      forPoliticianId: null,
    });
    expect(ensureNpc.ok).toBe(true);
    expect(await getPresidentId(db)).toBe(npcCandidate!.id);

    const member = (
      await db
        .select({ id: politicians.id })
        .from(assemblySeats)
        .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
        .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
        .limit(1)
    )[0]!;
    const intro = await introduceBill(db, {
      politicianId: member.id,
      title: `NPC President Action Act ${Date.now()}`,
      provisions: [{ lever: "welfare_generosity", delta: 0.05 }],
    });
    expect(intro.ok).toBe(true);
    if (!intro.ok) return;
    await scheduleFloor(db, { billId: intro.bill.id });
    const opened = await openLegislativeVote(db, {
      billId: intro.bill.id,
      purpose: "passage",
      closesAt: new Date(Date.now() - 1000),
    });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    await applyNpcBallots(db, opened.vote.id);
    await db
      .update(legislativeBallots)
      .set({ vote: "yes" })
      .where(eq(legislativeBallots.voteId, opened.vote.id));
    await resolveLegislativeVote(db, opened.vote.id);

    const npc = await npcPresidentialDecision(db, intro.bill.id);
    expect(npc.ok).toBe(true);
  }, 120_000);
});
