/**
 * Web façade over the authoritative legislative service.
 */
import { getDb } from "@/lib/db";
import {
  introduceBill as introduceBillAuth,
  openLegislativeVote,
  castLegislativeBallot,
  resolveLegislativeVote,
  presidentialReview as presidentialReviewAuth,
  npcPresidentialDecision as npcPresidentialDecisionAuth,
  referBillToCommittee,
  reportFromCommittee,
  scheduleFloor,
  proposeAmendment,
  postDebateMessage,
  issueWhip,
  applyNpcBallots,
  ensureDefaultCommittees,
  isSittingMember,
  getPresidentId,
  type PolicyProvision,
} from "@lorsain/db/services/legislature";
import {
  bills,
  billVotes,
  legislativeVotes,
  legislativeBallots,
  politicians,
  billAmendments,
  billDebateMessages,
  billVersions,
} from "@lorsain/db/schema";
import { desc, eq } from "@lorsain/db/drizzle";

export type { PolicyProvision };

export async function isSittingAssemblyMember(politicianId: string) {
  return isSittingMember(getDb(), politicianId);
}

export async function introduceBill(opts: {
  politicianId: string;
  title: string;
  summary?: string;
  body?: string;
  provisions?: PolicyProvision[];
}) {
  return introduceBillAuth(getDb(), opts);
}

export async function openBillVote(opts: {
  billId: string;
  closesAt: Date;
  purpose?: "passage" | "override";
  threshold?: "simple_majority" | "absolute_majority" | "constitutional_override";
}) {
  const db = getDb();
  if (opts.purpose !== "override") {
    await scheduleFloor(db, { billId: opts.billId });
  }
  return openLegislativeVote(db, {
    billId: opts.billId,
    purpose: opts.purpose ?? "passage",
    closesAt: opts.closesAt,
    thresholdKind: opts.threshold ?? (opts.purpose === "override" ? "constitutional_override" : "absolute_majority"),
  });
}

export async function castBillVote(opts: {
  billId: string;
  politicianId: string;
  vote: "yes" | "no" | "abstain";
}) {
  const db = getDb();
  const open = await db
    .select()
    .from(legislativeVotes)
    .where(eq(legislativeVotes.billId, opts.billId))
    .orderBy(desc(legislativeVotes.createdAt))
    .limit(5);
  const vote = open.find((v) => v.status === "open");
  if (!vote) return { ok: false as const, error: "No open vote for this bill" };
  return castLegislativeBallot(db, {
    voteId: vote.id,
    politicianId: opts.politicianId,
    vote: opts.vote,
  });
}

export async function resolveBillVote(billId: string) {
  const db = getDb();
  const open = await db
    .select()
    .from(legislativeVotes)
    .where(eq(legislativeVotes.billId, billId))
    .orderBy(desc(legislativeVotes.createdAt))
    .limit(5);
  const vote = open.find((v) => v.status === "open" || v.status === "resolved");
  if (!vote) return { ok: false as const, error: "No vote found" };
  if (vote.status === "open" && Date.now() < vote.closesAt.getTime()) {
    // Force-close for admin/test: still require deadline unless overdue
    return { ok: false as const, error: "Vote still open" };
  }
  return resolveLegislativeVote(db, vote.id);
}

export async function presidentialReview(opts: {
  billId: string;
  decision: "sign" | "return";
  note?: string;
  actorPoliticianId?: string | null;
}) {
  return presidentialReviewAuth(getDb(), {
    billId: opts.billId,
    decision: opts.decision,
    note: opts.note,
    actorPoliticianId: opts.actorPoliticianId ?? null,
    allowNpc: !opts.actorPoliticianId,
  });
}

export async function npcPresidentialDecision(billId: string) {
  return npcPresidentialDecisionAuth(getDb(), billId);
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
  const legVotes = await db
    .select()
    .from(legislativeVotes)
    .where(eq(legislativeVotes.billId, id))
    .orderBy(desc(legislativeVotes.createdAt));
  const author = await db
    .select({ fullName: politicians.fullName, slug: politicians.slug })
    .from(politicians)
    .where(eq(politicians.id, bill.introducedBy))
    .limit(1);
  const amendments = await db
    .select()
    .from(billAmendments)
    .where(eq(billAmendments.billId, id))
    .orderBy(desc(billAmendments.createdAt));
  const debate = await db
    .select()
    .from(billDebateMessages)
    .where(eq(billDebateMessages.billId, id))
    .orderBy(desc(billDebateMessages.createdAt))
    .limit(40);
  const versions = await db
    .select()
    .from(billVersions)
    .where(eq(billVersions.billId, id))
    .orderBy(desc(billVersions.version));

  const latestVote = legVotes[0];
  let rollCall: Array<{
    politicianId: string;
    fullName: string;
    slug: string;
    vote: string;
    followedWhip: boolean | null;
  }> = [];
  if (latestVote) {
    const ballots = await db
      .select({
        politicianId: legislativeBallots.politicianId,
        vote: legislativeBallots.vote,
        followedWhip: legislativeBallots.followedWhip,
        fullName: politicians.fullName,
        slug: politicians.slug,
      })
      .from(legislativeBallots)
      .innerJoin(politicians, eq(legislativeBallots.politicianId, politicians.id))
      .where(eq(legislativeBallots.voteId, latestVote.id))
      .orderBy(politicians.fullName)
      .limit(420);
    rollCall = ballots.map((b) => ({
      politicianId: b.politicianId,
      fullName: b.fullName,
      slug: b.slug,
      vote: b.vote,
      followedWhip: b.followedWhip,
    }));
  }

  return {
    bill,
    votes,
    author: author[0] ?? null,
    legislativeVotes: legVotes,
    amendments,
    debate,
    versions,
    rollCall,
    latestVoteId: latestVote?.id ?? null,
  };
}

export async function getPresidentPoliticianId() {
  return getPresidentId(getDb());
}

export {
  referBillToCommittee,
  reportFromCommittee,
  scheduleFloor,
  proposeAmendment,
  postDebateMessage,
  issueWhip,
  applyNpcBallots,
  ensureDefaultCommittees,
  openLegislativeVote,
  castLegislativeBallot,
  resolveLegislativeVote,
};
