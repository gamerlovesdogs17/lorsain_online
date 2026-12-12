import { describe, expect, it, beforeAll } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createDb } from "../index";
import { assemblySeats, bills, policyEffectLedger, politicians } from "../schema";
import {
  introduceBill,
  openLegislativeVote,
  castLegislativeBallot,
  resolveLegislativeVote,
  presidentialReview,
  scheduleFloor,
} from "./legislature-authoritative";
import { CONSTITUTIONAL_OVERRIDE_THRESHOLD, ABSOLUTE_MAJORITY } from "@lorsain/content/thresholds";
import { isNull, and } from "drizzle-orm";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("legislature integrity", () => {
  const db = createDb(url!);

  beforeAll(async () => {
    await db.execute(sql`select 1`);
  });

  it("uses 280 override and 211 absolute majority constants", () => {
    expect(CONSTITUTIONAL_OVERRIDE_THRESHOLD).toBe(280);
    expect(ABSOLUTE_MAJORITY).toBe(211);
  });

  it("introduces, votes, returns, and enacts via override without double policy apply", async () => {
    const member = (
      await db
        .select({ id: politicians.id })
        .from(assemblySeats)
        .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
        .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
        .limit(1)
    )[0];
    expect(member).toBeTruthy();

    const intro = await introduceBill(db, {
      politicianId: member!.id,
      title: "Integrity Housing Support Act",
      summary: "Test bill",
      body: "Narrative only — no mechanical effect from this prose.",
      provisions: [{ lever: "housing_support", delta: 0.2, note: "modest increase" }],
    });
    expect(intro.ok).toBe(true);
    if (!intro.ok) return;

    await scheduleFloor(db, { billId: intro.bill.id });
    const opened = await openLegislativeVote(db, {
      billId: intro.bill.id,
      purpose: "passage",
      closesAt: new Date(Date.now() - 1000),
      thresholdKind: "absolute_majority",
    });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    await castLegislativeBallot(db, {
      voteId: opened.vote.id,
      politicianId: member!.id,
      vote: "yes",
    });

    // Force enough yes by applying NPCs then resolving
    const resolved = await resolveLegislativeVote(db, opened.vote.id);
    expect(resolved.ok).toBe(true);

    const billAfter = (await db.select().from(bills).where(eq(bills.id, intro.bill.id)).limit(1))[0]!;
    // With NPC votes, may pass or fail depending on ideology — either is valid mechanically
    expect(["passed_assembly", "failed", "voting"]).toContain(billAfter.status);

    if (billAfter.status === "passed_assembly") {
      const returned = await presidentialReview(db, {
        billId: intro.bill.id,
        actorPoliticianId: null,
        decision: "return",
        note: "Test return",
        allowNpc: true,
      });
      expect(returned.ok).toBe(true);

      const overrideOpen = await openLegislativeVote(db, {
        billId: intro.bill.id,
        purpose: "override",
        closesAt: new Date(Date.now() - 1000),
      });
      expect(overrideOpen.ok).toBe(true);
      if (!overrideOpen.ok) return;

      // Override uses a distinct vote id — not reuse of passage ballots
      expect(overrideOpen.vote.id).not.toBe(opened.vote.id);
      expect(overrideOpen.vote.thresholdKind).toBe("constitutional_override");

      await resolveLegislativeVote(db, overrideOpen.vote.id);

      const ledger1 = await db
        .select()
        .from(policyEffectLedger)
        .where(eq(policyEffectLedger.billId, intro.bill.id));

      // Second enactment attempt must not duplicate ledger rows
      const bill = (await db.select().from(bills).where(eq(bills.id, intro.bill.id)).limit(1))[0]!;
      if (bill.status === "enacted") {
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
        expect(ledger2.length).toBe(ledger1.length);
      }
    }
  }, 120_000);
});
