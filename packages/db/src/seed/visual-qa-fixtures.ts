/**
 * Seed legitimate legislative fixture states for visual QA screenshots.
 * Run: pnpm --filter @lorsain/db exec tsx src/seed/visual-qa-fixtures.ts
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, isNull, sql } from "drizzle-orm";
import { createDb } from "../index";
import {
  assemblySeats,
  politicians,
  legislativeBallots,
  committees,
} from "../schema";
import {
  introduceBill,
  scheduleFloor,
  openLegislativeVote,
  applyNpcBallots,
  resolveLegislativeVote,
  presidentialReview,
  referBillToCommittee,
  ensureDefaultCommittees,
  postDebateMessage,
  proposeAmendment,
  getPresidentId,
} from "../services/legislature-authoritative";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

const db = createDb(url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

async function forcePass(voteId: string) {
  await applyNpcBallots(db, voteId);
  await db
    .update(legislativeBallots)
    .set({ vote: "yes" })
    .where(eq(legislativeBallots.voteId, voteId));
  return resolveLegislativeVote(db, voteId);
}

async function main() {
  const member = (
    await db
      .select({ id: politicians.id })
      .from(assemblySeats)
      .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
      .where(and(isNull(assemblySeats.vacatedAt), sql`${politicians.isNpc} = true`))
      .limit(1)
  )[0];
  if (!member) throw new Error("No sitting NPC member");
  const presidentId = await getPresidentId(db);

  const out: Record<string, string> = {};

  {
    const intro = await introduceBill(db, {
      politicianId: member.id,
      title: "QA Enacted Housing Act",
      summary: "Visual QA enacted legislation",
      body: "Section 1. Housing support expands under structured provision only.",
      provisions: [{ lever: "housing_support", delta: 0.08 }],
    });
    if (!intro.ok) throw new Error(intro.error);
    await scheduleFloor(db, { billId: intro.bill.id });
    const opened = await openLegislativeVote(db, {
      billId: intro.bill.id,
      purpose: "passage",
      closesAt: new Date(Date.now() - 1000),
    });
    if (!opened.ok) throw new Error(opened.error);
    await forcePass(opened.vote.id);
    await presidentialReview(db, {
      billId: intro.bill.id,
      actorPoliticianId: presidentId,
      decision: "sign",
    });
    out.enacted = intro.bill.id;
  }

  {
    const intro = await introduceBill(db, {
      politicianId: member.id,
      title: "QA Returned Climate Act",
      summary: "Visual QA presidential return",
      body: "Climate ambition increase presented to the Assembly.",
      provisions: [{ lever: "climate_ambition", delta: 0.2 }],
    });
    if (!intro.ok) throw new Error(intro.error);
    await scheduleFloor(db, { billId: intro.bill.id });
    await postDebateMessage(db, {
      billId: intro.bill.id,
      authorId: member.id,
      body: "The chamber must act on climate with measurable levers.",
    });
    await proposeAmendment(db, {
      billId: intro.bill.id,
      sponsorId: member.id,
      title: "Narrow the ambition",
      provisionsDelta: [{ lever: "climate_ambition", delta: -0.05 }],
    });
    const opened = await openLegislativeVote(db, {
      billId: intro.bill.id,
      purpose: "passage",
      closesAt: new Date(Date.now() - 1000),
    });
    if (!opened.ok) throw new Error(opened.error);
    await forcePass(opened.vote.id);
    await presidentialReview(db, {
      billId: intro.bill.id,
      actorPoliticianId: presidentId,
      decision: "return",
      note: "Returned with objections for Visual QA.",
    });
    out.returned = intro.bill.id;
  }

  {
    const intro = await introduceBill(db, {
      politicianId: member.id,
      title: "QA Active Vote Labor Act",
      summary: "Visual QA open legislative vote",
      body: "Labor protection floor vote.",
      provisions: [{ lever: "labor_protection", delta: 0.1 }],
    });
    if (!intro.ok) throw new Error(intro.error);
    await scheduleFloor(db, { billId: intro.bill.id });
    const opened = await openLegislativeVote(db, {
      billId: intro.bill.id,
      purpose: "passage",
      closesAt: new Date(Date.now() + 86_400_000),
    });
    if (!opened.ok) throw new Error(opened.error);
    out.voting = intro.bill.id;
    out.voteId = opened.vote.id;
  }

  {
    await ensureDefaultCommittees(db);
    const c = (await db.select().from(committees).limit(1))[0];
    const intro = await introduceBill(db, {
      politicianId: member.id,
      title: "QA Committee Policing Act",
      summary: "Visual QA committee proceedings",
      body: "Referred for committee consideration.",
      provisions: [{ lever: "policing_intensity", delta: -0.05 }],
    });
    if (!intro.ok) throw new Error(intro.error);
    if (!c) throw new Error("No committee");
    await referBillToCommittee(db, { billId: intro.bill.id, committeeId: c.id });
    out.committee = intro.bill.id;
  }

  {
    const opened = await openLegislativeVote(db, {
      billId: out.returned!,
      purpose: "override",
      closesAt: new Date(Date.now() + 86_400_000),
    });
    if (opened.ok) {
      out.override = out.returned!;
      out.overrideVoteId = opened.vote.id;
    } else {
      console.warn("override open:", opened.error);
    }
  }

  const counts = await db.execute(sql`select status, count(*)::int as n from bills group by status order by n desc`);
  const payload = { out, counts, at: new Date().toISOString() };
  console.log(JSON.stringify(payload, null, 2));
  const reportDir = path.join(root, "docs/qa/phase2/final");
  fs.mkdirSync(reportDir, { recursive: true });
  fs.writeFileSync(path.join(reportDir, "visual-fixtures.json"), JSON.stringify(payload, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
