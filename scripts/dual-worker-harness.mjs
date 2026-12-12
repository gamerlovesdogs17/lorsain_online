#!/usr/bin/env node
/**
 * Dual-worker concurrency harness.
 *
 * Run (from repo root):
 *   pnpm --filter @lorsain/db exec tsx ../../scripts/dual-worker-harness.mjs
 *
 * Uses TWO separate createDb connections to race:
 *  1) daily tick advance (same optimistic tickIndex + metadata lock as sim-worker)
 *  2) resolveElectionAuthoritative on the same due election
 *
 * Writes docs/qa/phase2/final/DUAL_WORKER_HARNESS.md with PASS/FAIL.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "docs/qa/phase2/final/DUAL_WORKER_HARNESS.md");
const dbHref = (rel) => pathToFileURL(path.join(root, rel)).href;

function loadEnv() {
  for (const rel of [".env", "apps/web/.env"]) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (m && process.env[m[1]] == null) process.env[m[1]] = m[2];
    }
  }
}
loadEnv();

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

function readMeta(raw) {
  if (raw && typeof raw === "object") return raw;
  return {};
}

/**
 * Mirrors apps/sim-worker maybeAdvanceScheduledTick — optimistic lock on tickIndex.
 */
async function maybeAdvanceScheduledTick(db, workerId, helpers, { forceDue = false } = {}) {
  const { worldState, and, eq, advanceGameDateByTicks, nextScheduledTickAfter } = helpers;

  const rows = await db.select().from(worldState).limit(1);
  const ws = rows[0];
  if (!ws) return { advanced: false, reason: "no_world" };

  const meta = readMeta(ws.metadata);
  const now = new Date();

  let dueAt;
  if (forceDue) {
    dueAt = new Date(now.getTime() - 1000);
  } else if (meta.nextTickDueAt) {
    dueAt = new Date(meta.nextTickDueAt);
  } else if (ws.lastTickAt) {
    dueAt = nextScheduledTickAfter(new Date(ws.lastTickAt));
  } else {
    dueAt = nextScheduledTickAfter(new Date(ws.realEpochStartedAt));
  }

  if (now.getTime() < dueAt.getTime()) {
    return { advanced: false, reason: "not_due", tickIndex: ws.tickIndex, gameDate: ws.gameDate };
  }

  if (meta.tickLockUntil && meta.tickLockHolder && meta.tickLockHolder !== workerId) {
    if (new Date(meta.tickLockUntil).getTime() > now.getTime()) {
      return { advanced: false, reason: "locked" };
    }
  }

  const lockUntil = new Date(now.getTime() + 60_000).toISOString();
  const nextTick = ws.tickIndex + 1;
  const nextDate = advanceGameDateByTicks(ws.gameDate, 1);
  const nextDue = nextScheduledTickAfter(now).toISOString();

  const claimed = await db
    .update(worldState)
    .set({
      tickIndex: nextTick,
      gameDate: nextDate,
      lastTickAt: now.toISOString(),
      metadata: {
        ...meta,
        tickLockHolder: workerId,
        tickLockUntil: lockUntil,
        nextTickDueAt: nextDue,
        lastTickWorker: workerId,
      },
    })
    .where(and(eq(worldState.id, ws.id), eq(worldState.tickIndex, ws.tickIndex)))
    .returning({ tickIndex: worldState.tickIndex, gameDate: worldState.gameDate });

  if (!claimed[0]) {
    return { advanced: false, reason: "lost_race" };
  }

  return {
    advanced: true,
    tickIndex: claimed[0].tickIndex,
    gameDate: claimed[0].gameDate,
  };
}

async function main() {
  const startedAt = new Date().toISOString();
  console.log("Dual-worker harness against", url.replace(/:[^:@]+@/, ":***@"));

  const { createDb } = await import(dbHref("packages/db/src/index.ts"));
  const { resolveElectionAuthoritative } = await import(
    dbHref("packages/db/src/services/resolve-election.ts")
  );
  const schema = await import(dbHref("packages/db/src/schema/index.ts"));
  const { and, eq, sql } = await import(dbHref("packages/db/src/drizzle.ts"));
  const { advanceGameDateByTicks, nextScheduledTickAfter } = await import(
    dbHref("packages/sim-core/src/index.ts")
  );
  const {
    worldState,
    offices,
    politicians,
    elections,
    electionWindows,
    electionElectorates,
    candidacies,
  } = schema;

  const tickHelpers = {
    worldState,
    and,
    eq,
    advanceGameDateByTicks,
    nextScheduledTickAfter,
  };

  const dbA = createDb(url);
  const dbB = createDb(url);

  const results = {
    tick: { pass: false, before: null, after: null, advancedCount: 0, reasons: [] },
    election: { pass: false, successes: 0, alreadyResolved: 0, failures: 0, elected: [] },
  };

  // ---------- 1) Concurrent tick advance ----------
  const wsBefore = (await dbA.select().from(worldState).limit(1))[0];
  if (!wsBefore) throw new Error("no world_state row");
  results.tick.before = wsBefore.tickIndex;

  // Force due: set nextTickDueAt in the past so both workers see a due tick
  const meta = readMeta(wsBefore.metadata);
  await dbA
    .update(worldState)
    .set({
      metadata: {
        ...meta,
        nextTickDueAt: new Date(Date.now() - 5_000).toISOString(),
        tickLockUntil: null,
        tickLockHolder: null,
      },
    })
    .where(eq(worldState.id, wsBefore.id));

  const [tickA, tickB] = await Promise.all([
    maybeAdvanceScheduledTick(dbA, "harness-worker-a", tickHelpers, { forceDue: true }),
    maybeAdvanceScheduledTick(dbB, "harness-worker-b", tickHelpers, { forceDue: true }),
  ]);

  results.tick.reasons = [
    `A: advanced=${tickA.advanced} reason=${tickA.reason ?? "ok"} tick=${tickA.tickIndex ?? "-"}`,
    `B: advanced=${tickB.advanced} reason=${tickB.reason ?? "ok"} tick=${tickB.tickIndex ?? "-"}`,
  ];
  results.tick.advancedCount = [tickA, tickB].filter((r) => r.advanced).length;

  const wsAfter = (await dbA.select().from(worldState).limit(1))[0];
  results.tick.after = wsAfter.tickIndex;
  results.tick.pass =
    results.tick.advancedCount === 1 && results.tick.after === results.tick.before + 1;

  console.log(
    `Tick race: before=${results.tick.before} after=${results.tick.after} advancedCount=${results.tick.advancedCount} → ${results.tick.pass ? "PASS" : "FAIL"}`,
  );
  for (const line of results.tick.reasons) console.log("  ", line);

  // ---------- 2) Concurrent election resolve ----------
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
        termLengthMonths: 48,
      })
      .returning();
  }

  const pols = await dbA
    .select()
    .from(politicians)
    .where(sql`is_npc = true`)
    .limit(3);
  if (pols.length < 2) throw new Error("need ≥2 NPC politicians");

  const past = new Date(Date.now() - 120_000);
  const stamp = Date.now();
  const [el] = await dbA
    .insert(elections)
    .values({
      officeId: office.id,
      electionType: "assembly_stv_constituency",
      constituencyId: "C047",
      scheduledAt: past,
      status: "awaiting_count",
      simSeed: 777001,
    })
    .returning();

  await dbA.insert(electionWindows).values({
    electionId: el.id,
    filingOpensAt: past,
    filingClosesAt: past,
    campaignOpensAt: past,
    campaignClosesAt: past,
    votingOpensAt: past,
    votingClosesAt: past,
    title: `Dual-worker race ${stamp}`,
    seats: 1,
  });

  const support = Object.fromEntries(
    pols.slice(0, 3).map((p, i) => [p.id, i === 0 ? 0.5 : i === 1 ? 0.3 : 0.2]),
  );
  await dbA.insert(electionElectorates).values({
    electionId: el.id,
    constituencyId: "C047",
    hiddenState: { seed: 777001, salience: 0.55, support },
  });
  for (const p of pols.slice(0, 3)) {
    await dbA.insert(candidacies).values({ electionId: el.id, politicianId: p.id });
  }

  const [resA, resB] = await Promise.all([
    resolveElectionAuthoritative(dbA, el.id, "harness-worker-a"),
    resolveElectionAuthoritative(dbB, el.id, "harness-worker-b"),
  ]);

  const outcomes = [resA, resB];
  const primarySuccesses = outcomes.filter((r) => r.ok && !r.alreadyResolved && (r.elected?.length ?? 0) > 0);
  const already = outcomes.filter((r) => r.ok && r.alreadyResolved);
  const failures = outcomes.filter((r) => !r.ok);

  results.election.successes = primarySuccesses.length;
  results.election.alreadyResolved = already.length;
  results.election.failures = failures.length;
  results.election.elected = primarySuccesses[0]?.elected ?? [];

  // Exactly one connection should perform the institutional resolve (ok + elected),
  // the other should either fail the claim or see alreadyResolved.
  const final = (await dbA.select().from(elections).where(eq(elections.id, el.id)).limit(1))[0];
  results.election.pass =
    final?.status === "resolved" &&
    Boolean(final.resolvedAt) &&
    primarySuccesses.length === 1 &&
    primarySuccesses.length + already.length + failures.length === 2;

  console.log(
    `Election race: successes=${results.election.successes} alreadyResolved=${results.election.alreadyResolved} failures=${results.election.failures} status=${final?.status} → ${results.election.pass ? "PASS" : "FAIL"}`,
  );
  console.log("  A:", JSON.stringify(resA));
  console.log("  B:", JSON.stringify(resB));

  const overall = results.tick.pass && results.election.pass ? "PASS" : "FAIL";
  const finishedAt = new Date().toISOString();

  const md = `# Dual-worker harness evidence

**Overall: ${overall}**

- Started: ${startedAt}
- Finished: ${finishedAt}
- Database: \`${url.replace(/:[^:@]+@/, ":***@")}\`
- Method: two \`createDb\` connections; tick logic mirrors \`apps/sim-worker\` optimistic \`tickIndex\` claim; election uses \`resolveElectionAuthoritative\` from \`@lorsain/db/services/resolve-election\`.

## 1. Concurrent daily tick advance — ${results.tick.pass ? "PASS" : "FAIL"}

| Metric | Value |
|--------|-------|
| tickIndex before | ${results.tick.before} |
| tickIndex after | ${results.tick.after} |
| workers that advanced | ${results.tick.advancedCount} |
| expected advanced | 1 |
| expected delta | +1 |

Worker outcomes:
${results.tick.reasons.map((r) => `- ${r}`).join("\n")}

Assertion: \`tickIndex\` advances **exactly once** under concurrent due-tick races.

## 2. Concurrent election resolve — ${results.election.pass ? "PASS" : "FAIL"}

| Metric | Value |
|--------|-------|
| electionId | \`${el.id}\` |
| primary successes (ok && elected && !alreadyResolved) | ${results.election.successes} |
| alreadyResolved responses | ${results.election.alreadyResolved} |
| claim failures | ${results.election.failures} |
| final status | ${final?.status} |
| resolvedAt set | ${Boolean(final?.resolvedAt)} |
| elected | ${(results.election.elected ?? []).map((id) => "`" + id.slice(0, 8) + "`").join(", ") || "(n/a)"} |

Worker outcomes:
- A: \`${JSON.stringify(resA)}\`
- B: \`${JSON.stringify(resB)}\`

Assertion: exactly **one** successful institutional resolve; election ends \`resolved\` once.

## Summary

| Check | Result |
|-------|--------|
| Tick advances once | ${results.tick.pass ? "PASS" : "FAIL"} |
| Election resolves once | ${results.election.pass ? "PASS" : "FAIL"} |
| **Overall** | **${overall}** |
`;

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, md, "utf8");
  console.log("\nWrote", OUT);
  console.log("\nOVERALL:", overall);

  // postgres-js pools stay open; force exit
  process.exit(overall === "PASS" ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  const failMd = `# Dual-worker harness evidence\n\n**Overall: FAIL**\n\nHarness crashed before completing:\n\n\`\`\`\n${err?.stack ?? err}\n\`\`\`\n`;
  try {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, failMd, "utf8");
  } catch {
    /* ignore */
  }
  process.exit(1);
});
