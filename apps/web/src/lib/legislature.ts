/**
 * Phase 2C legislative vertical slice.
 * Narrative bill text ≠ mechanical effects. Only `provisions` mutate policy state.
 */
import { and, desc, eq, isNull, sql } from "@lorsain/db/drizzle";
import {
  assemblySeats,
  bills,
  billVotes,
  offices,
  officeHolders,
  politicians,
  worldState,
} from "@lorsain/db/schema";
import { MAJORITY_THRESHOLD } from "@lorsain/content/parties";
import { getDb } from "@/lib/db";

export type PolicyProvision = {
  lever: string;
  delta: number;
  note?: string;
};

export type BillStatus =
  | "introduced"
  | "in_committee"
  | "floor"
  | "voting"
  | "passed_assembly"
  | "returned"
  | "enacted"
  | "failed"
  | "expired";

function shortCodeFromTitle(title: string, tick: number): string {
  const base = title
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 8);
  return `B-${base || "BILL"}-${tick}`;
}

export async function isSittingAssemblyMember(politicianId: string): Promise<boolean> {
  const db = getDb();
  const seat = await db
    .select({ id: assemblySeats.id })
    .from(assemblySeats)
    .where(
      and(
        eq(assemblySeats.politicianId, politicianId),
        isNull(assemblySeats.vacatedAt),
      ),
    )
    .limit(1);
  return Boolean(seat[0]);
}

export async function introduceBill(opts: {
  politicianId: string;
  title: string;
  summary?: string;
  body?: string;
  provisions?: PolicyProvision[];
  jurisdiction?: string;
}) {
  if (!(await isSittingAssemblyMember(opts.politicianId))) {
    return { ok: false as const, error: "Only sitting Assembly members may introduce bills" };
  }
  if (!opts.title.trim()) return { ok: false as const, error: "Title required" };

  const db = getDb();
  const ws = await db.select().from(worldState).limit(1);
  const tick = ws[0]?.tickIndex ?? 0;
  let code = shortCodeFromTitle(opts.title, tick);
  // Ensure uniqueness
  const clash = await db.select({ id: bills.id }).from(bills).where(eq(bills.shortCode, code)).limit(1);
  if (clash[0]) code = `${code}-${Date.now().toString(36).slice(-4)}`;

  const [row] = await db
    .insert(bills)
    .values({
      title: opts.title.trim(),
      shortCode: code,
      summary: opts.summary?.trim() || null,
      body: opts.body?.trim() || null,
      introducedBy: opts.politicianId,
      jurisdiction: opts.jurisdiction ?? "national",
      status: "introduced",
      provisions: opts.provisions ?? [],
      metadata: { narrativeOnly: true },
    })
    .returning();

  return { ok: true as const, bill: row! };
}

export async function openBillVote(opts: {
  billId: string;
  closesAt: Date;
  threshold?: "simple_majority" | "constitutional_override";
}) {
  const db = getDb();
  const updated = await db
    .update(bills)
    .set({
      status: "voting",
      voteOpensAt: new Date(),
      voteClosesAt: opts.closesAt,
      threshold: opts.threshold ?? "simple_majority",
    })
    .where(and(eq(bills.id, opts.billId), sql`${bills.status} in ('introduced','floor','in_committee','returned')`))
    .returning();
  if (!updated[0]) return { ok: false as const, error: "Bill not eligible to open for vote" };
  return { ok: true as const, bill: updated[0] };
}

export async function castBillVote(opts: {
  billId: string;
  politicianId: string;
  vote: "yes" | "no" | "abstain";
}) {
  if (!(await isSittingAssemblyMember(opts.politicianId))) {
    return { ok: false as const, error: "Not a sitting member" };
  }
  const db = getDb();
  const bill = (await db.select().from(bills).where(eq(bills.id, opts.billId)).limit(1))[0];
  if (!bill || bill.status !== "voting") {
    return { ok: false as const, error: "Vote not open" };
  }
  if (bill.voteClosesAt && Date.now() > bill.voteClosesAt.getTime()) {
    return { ok: false as const, error: "Vote closed" };
  }

  try {
    await db.insert(billVotes).values({
      billId: opts.billId,
      politicianId: opts.politicianId,
      vote: opts.vote,
      round: 1,
    });
  } catch {
    // Allow one change: update existing vote
    await db
      .update(billVotes)
      .set({ vote: opts.vote, votedAt: new Date() })
      .where(
        and(
          eq(billVotes.billId, opts.billId),
          eq(billVotes.politicianId, opts.politicianId),
          eq(billVotes.round, 1),
        ),
      );
  }

  return { ok: true as const };
}

/** Deterministic NPC vote from party loyalty + ideology lean in npcTraits. */
export function npcVoteForBill(opts: {
  partyShort: string | null;
  ideologyEconomic?: number;
  provisions: PolicyProvision[];
}): "yes" | "no" | "abstain" {
  const lean = opts.provisions.reduce((s, p) => s + p.delta, 0);
  const econ = opts.ideologyEconomic ?? 0;
  // Labour/Green lean yes on social/green positive deltas; NU/PM more resistant
  let score = lean * 0.5 + econ * lean * 0.3;
  if (opts.partyShort === "LAB" || opts.partyShort === "GRN") score += 0.15;
  if (opts.partyShort === "NU" || opts.partyShort === "PM") score -= 0.1;
  if (Math.abs(score) < 0.05) return "abstain";
  return score > 0 ? "yes" : "no";
}

export async function applyNpcVotesForOpenBill(billId: string) {
  const db = getDb();
  const bill = (await db.select().from(bills).where(eq(bills.id, billId)).limit(1))[0];
  if (!bill || bill.status !== "voting") return { applied: 0 };

  const members = await db
    .select({
      politicianId: assemblySeats.politicianId,
      isNpc: politicians.isNpc,
      traits: politicians.npcTraits,
      partyShort: sql<string | null>`(
        select p.short_name from party_memberships pm
        join parties p on p.id = pm.party_id
        where pm.politician_id = ${assemblySeats.politicianId}
          and pm.left_at is null
        limit 1
      )`,
    })
    .from(assemblySeats)
    .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
    .where(and(isNull(assemblySeats.vacatedAt), sql`${assemblySeats.politicianId} is not null`));

  const existing = await db
    .select({ politicianId: billVotes.politicianId })
    .from(billVotes)
    .where(and(eq(billVotes.billId, billId), eq(billVotes.round, 1)));
  const voted = new Set(existing.map((v) => v.politicianId));

  const provisions = (bill.provisions ?? []) as PolicyProvision[];
  let applied = 0;
  for (const m of members) {
    if (!m.politicianId || !m.isNpc || voted.has(m.politicianId)) continue;
    const traits = (m.traits ?? {}) as { ideology?: { economic?: number } };
    const vote = npcVoteForBill({
      partyShort: m.partyShort,
      ideologyEconomic: traits.ideology?.economic,
      provisions,
    });
    await db.insert(billVotes).values({
      billId,
      politicianId: m.politicianId,
      vote,
      round: 1,
    });
    applied += 1;
  }
  return { applied };
}

export async function resolveBillVote(billId: string) {
  const db = getDb();
  const bill = (await db.select().from(bills).where(eq(bills.id, billId)).limit(1))[0];
  if (!bill) return { ok: false as const, error: "missing bill" };
  if (bill.status !== "voting") return { ok: false as const, error: "not voting" };

  // Ensure NPCs have voted before tally (humans keep their own votes)
  await applyNpcVotesForOpenBill(billId);

  const votes = await db
    .select()
    .from(billVotes)
    .where(and(eq(billVotes.billId, billId), eq(billVotes.round, 1)));

  const yes = votes.filter((v) => v.vote === "yes").length;
  const no = votes.filter((v) => v.vote === "no").length;
  const abstain = votes.filter((v) => v.vote === "abstain").length;
  const threshold =
    bill.threshold === "constitutional_override"
      ? Math.ceil(MAJORITY_THRESHOLD * 1.5) // placeholder until canon override % imported
      : MAJORITY_THRESHOLD;
  const passed = yes >= threshold && yes > no;

  const [updated] = await db
    .update(bills)
    .set({
      yesCount: yes,
      noCount: no,
      abstainCount: abstain,
      status: passed ? "passed_assembly" : "failed",
      resolvedAt: passed ? null : new Date(),
      metadata: {
        ...(typeof bill.metadata === "object" && bill.metadata ? bill.metadata : {}),
        voteThreshold: threshold,
        rollCallCount: votes.length,
      },
    })
    .where(eq(bills.id, billId))
    .returning();

  return { ok: true as const, bill: updated!, passed, yes, no, abstain, threshold };
}

export async function presidentialReview(opts: {
  billId: string;
  decision: "sign" | "return";
  note?: string;
  /** When null, resolve using the canonical/NPC president. */
  actorPoliticianId?: string | null;
}) {
  const db = getDb();
  const bill = (await db.select().from(bills).where(eq(bills.id, opts.billId)).limit(1))[0];
  if (!bill || bill.status !== "passed_assembly") {
    return { ok: false as const, error: "Bill not awaiting presidential review" };
  }

  if (opts.decision === "sign") {
    // Apply structured provisions into world metadata policy foundation
    const ws = await db.select().from(worldState).limit(1);
    if (ws[0]) {
      const meta = (ws[0].metadata ?? {}) as Record<string, unknown>;
      const policy = (meta.policyState ?? {}) as Record<string, number>;
      for (const p of (bill.provisions ?? []) as PolicyProvision[]) {
        policy[p.lever] = (policy[p.lever] ?? 0) + p.delta;
      }
      const enacted = Array.isArray(meta.enactedBills) ? [...(meta.enactedBills as string[])] : [];
      enacted.push(bill.shortCode);
      await db
        .update(worldState)
        .set({
          metadata: { ...meta, policyState: policy, enactedBills: enacted },
        })
        .where(eq(worldState.id, ws[0].id));
    }

    const [updated] = await db
      .update(bills)
      .set({
        status: "enacted",
        presidentialDecision: "signed",
        presidentialNote: opts.note ?? null,
        resolvedAt: new Date(),
      })
      .where(eq(bills.id, opts.billId))
      .returning();
    return { ok: true as const, bill: updated! };
  }

  const [updated] = await db
    .update(bills)
    .set({
      status: "returned",
      presidentialDecision: "returned",
      presidentialNote: opts.note ?? "Returned with objections",
    })
    .where(eq(bills.id, opts.billId))
    .returning();
  return { ok: true as const, bill: updated! };
}

/** NPC president: sign if net provision lean ≥ 0, else return. */
export async function npcPresidentialDecision(billId: string) {
  const db = getDb();
  const bill = (await db.select().from(bills).where(eq(bills.id, billId)).limit(1))[0];
  if (!bill) return { ok: false as const, error: "missing" };
  const lean = ((bill.provisions ?? []) as PolicyProvision[]).reduce((s, p) => s + p.delta, 0);
  return presidentialReview({
    billId,
    decision: lean >= 0 ? "sign" : "return",
    note: lean >= 0 ? "Signed by the President" : "Returned with objections",
  });
}

export async function listBills(limit = 40) {
  const db = getDb();
  return db.select().from(bills).orderBy(desc(bills.introducedAt)).limit(limit);
}

export async function getBill(id: string) {
  const db = getDb();
  const bill = (await db.select().from(bills).where(eq(bills.id, id)).limit(1))[0];
  if (!bill) return null;
  const votes = await db.select().from(billVotes).where(eq(billVotes.billId, id));
  const author = await db
    .select({ fullName: politicians.fullName, slug: politicians.slug })
    .from(politicians)
    .where(eq(politicians.id, bill.introducedBy))
    .limit(1);
  return { bill, votes, author: author[0] ?? null };
}

export async function getPresidentPoliticianId(): Promise<string | null> {
  const db = getDb();
  const off = await db
    .select({ id: offices.id })
    .from(offices)
    .where(eq(offices.officeType, "president"))
    .limit(1);
  if (!off[0]) return null;
  const hold = await db
    .select({ politicianId: officeHolders.politicianId })
    .from(officeHolders)
    .where(and(eq(officeHolders.officeId, off[0].id), isNull(officeHolders.vacatedAt)))
    .limit(1);
  return hold[0]?.politicianId ?? null;
}
