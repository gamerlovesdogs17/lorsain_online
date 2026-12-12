#!/usr/bin/env node
/**
 * Seed legitimate legislative fixture states for visual QA screenshots.
 * Uses authoritative services (not fake UI mocks).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const rel of [".env", "apps/web/.env"]) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] == null) process.env[m[1]] = m[2];
  }
}

const require = createRequire(import.meta.url);

async function loadDb() {
  // Prefer compiled/dist if present; otherwise use ts via vitest-style dynamic import from package
  const dbPkg = path.join(root, "packages/db/src/index.ts");
  const schemaPkg = path.join(root, "packages/db/src/schema/index.ts");
  const svc = path.join(root, "packages/db/src/services/legislature-authoritative.ts");
  // Use tsx if available
  try {
    await import("tsx/esm");
  } catch {
    /* may already be registered */
  }
  const { createDb } = await import(pathToFileURL(dbPkg).href);
  const schema = await import(pathToFileURL(schemaPkg).href);
  const leg = await import(pathToFileURL(svc).href);
  const drizzle = await import("drizzle-orm");
  return { createDb, schema, leg, drizzle };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL required");
  const { createDb, schema, leg, drizzle } = await loadDb();
  const { eq, and, isNull, sql } = drizzle;
  const {
    assemblySeats,
    politicians,
    legislativeBallots,
    committees,
    bills,
  } = schema;
  const {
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
  } = leg;

  const db = createDb(url);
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

  async function forcePass(voteId) {
    await applyNpcBallots(db, voteId);
    await db
      .update(legislativeBallots)
      .set({ vote: "yes" })
      .where(eq(legislativeBallots.voteId, voteId));
    return resolveLegislativeVote(db, voteId);
  }

  const out = {};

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

  // Override voting on returned bill
  {
    const opened = await openLegislativeVote(db, {
      billId: out.returned,
      purpose: "override",
      closesAt: new Date(Date.now() + 86_400_000),
    });
    if (opened.ok) {
      out.override = out.returned;
      out.overrideVoteId = opened.vote.id;
    } else {
      console.warn("override open:", opened.error);
    }
  }

  const counts = await db.execute(sql`select status, count(*)::int as n from bills group by status order by n desc`);
  console.log(JSON.stringify({ out, counts }, null, 2));
  const reportDir = path.join(root, "docs/qa/phase2/final");
  fs.mkdirSync(reportDir, { recursive: true });
  fs.writeFileSync(path.join(reportDir, "visual-fixtures.json"), JSON.stringify({ out, counts }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
