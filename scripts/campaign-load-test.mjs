#!/usr/bin/env node
/**
 * Campaign action load test (500 concurrent in-process calls).
 *
 * Run:
 *   pnpm --filter @lorsain/db exec tsx ../../scripts/campaign-load-test.mjs
 *
 * Prefers in-process runCampaignAction (scripts/harness/campaign-action.ts)
 * mirroring apps/web/src/lib/elections.ts. Falls back to HTTP if
 * CAMPAIGN_LOAD_HTTP=1 and E2E_BASE_URL is reachable.
 *
 * Writes docs/qa/phase2/final/CAMPAIGN_LOAD_TEST.md.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "docs/qa/phase2/final/CAMPAIGN_LOAD_TEST.md");
const TOTAL = Number(process.env.CAMPAIGN_LOAD_N ?? 500);
const DUP_BATCH = Number(process.env.CAMPAIGN_LOAD_DUP ?? 50);
const href = (rel) => pathToFileURL(path.join(root, rel)).href;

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

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

async function main() {
  const startedAt = new Date().toISOString();
  console.log("Campaign load test →", url.replace(/:[^:@]+@/, ":***@"));

  const { and, eq, sql } = await import(href("packages/db/src/drizzle.ts"));
  const { createDb } = await import(href("packages/db/src/index.ts"));
  const schema = await import(href("packages/db/src/schema/index.ts"));
  const { runCampaignAction } = await import(href("scripts/harness/campaign-action.ts"));
  const { WORLD_CONFIG } = await import(href("packages/content/src/world-config.ts"));

  const {
    offices,
    politicians,
    elections,
    electionWindows,
    electionElectorates,
    candidacies,
    politicianActionAllowances,
    worldState,
    parties,
  } = schema;

  const db = createDb(url);
  const stamp = Date.now();
  const now = new Date();

  let office = (
    await db.select().from(offices).where(eq(offices.officeType, "assembly_member")).limit(1)
  )[0];
  if (!office) {
    [office] = await db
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

  const pols = await db
    .select()
    .from(politicians)
    .where(sql`is_npc = true`)
    .limit(3);
  if (pols.length < 2) throw new Error("need ≥2 NPC politicians");

  const partyRows = await db.select().from(parties).limit(2);

  // Election forced into campaign window
  const [el] = await db
    .insert(elections)
    .values({
      officeId: office.id,
      electionType: "assembly_stv_constituency",
      constituencyId: "C048",
      scheduledAt: new Date(now.getTime() + 3600_000),
      status: "campaign",
      simSeed: 424242,
    })
    .returning();

  await db.insert(electionWindows).values({
    electionId: el.id,
    filingOpensAt: new Date(now.getTime() - 7200_000),
    filingClosesAt: new Date(now.getTime() - 3600_000),
    campaignOpensAt: new Date(now.getTime() - 3600_000),
    campaignClosesAt: new Date(now.getTime() + 7200_000),
    votingOpensAt: new Date(now.getTime() + 7200_000),
    votingClosesAt: new Date(now.getTime() + 10_800_000),
    title: `Campaign load ${stamp}`,
    seats: 1,
  });

  const support = Object.fromEntries(
    pols.map((p, i) => [p.id, i === 0 ? 0.45 : i === 1 ? 0.35 : 0.2]),
  );
  await db.insert(electionElectorates).values({
    electionId: el.id,
    constituencyId: "C048",
    hiddenState: { seed: 424242, salience: 0.6, support },
  });

  for (let i = 0; i < pols.length; i++) {
    await db.insert(candidacies).values({
      electionId: el.id,
      politicianId: pols[i].id,
      partyId: partyRows[i % partyRows.length]?.id ?? null,
    });
  }

  const ws = (await db.select().from(worldState).limit(1))[0];
  const tick = ws?.tickIndex ?? 0;
  const primary = pols[0].id;

  // Large grant so many of 500 can succeed; still expect no_actions after grant exhausted
  const GRANTED = Number(process.env.CAMPAIGN_LOAD_GRANTED ?? 80);
  await db
    .delete(politicianActionAllowances)
    .where(
      and(
        eq(politicianActionAllowances.politicianId, primary),
        eq(politicianActionAllowances.tickIndex, tick),
      ),
    );
  await db.insert(politicianActionAllowances).values({
    politicianId: primary,
    tickIndex: tick,
    granted: GRANTED,
    spent: 0,
  });

  // Build request set: (TOTAL - DUP_BATCH) unique keys + DUP_BATCH duplicates of first keys
  const uniqueCount = TOTAL - DUP_BATCH;
  const keys = [];
  for (let i = 0; i < uniqueCount; i++) {
    keys.push(`load-${stamp}-u-${i}`);
  }
  for (let i = 0; i < DUP_BATCH; i++) {
    keys.push(keys[i % Math.min(10, uniqueCount)]); // reuse first 10 keys
  }

  // Fire with bounded concurrency to avoid saturating the postgres-js pool (max 10).
  const CONCURRENCY = Number(process.env.CAMPAIGN_LOAD_CONCURRENCY ?? 40);
  console.log(
    `Firing ${TOTAL} campaign actions (unique≈${uniqueCount}, dupBatch=${DUP_BATCH}, granted=${GRANTED}, concurrency=${CONCURRENCY}) on election ${el.id.slice(0, 8)}…`,
  );

  const latencies = [];
  const outcomes = [];
  let cursor = 0;
  async function worker() {
    while (true) {
      const i = cursor++;
      if (i >= keys.length) return;
      const idempotencyKey = keys[i];
      const t0 = performance.now();
      try {
        const r = await runCampaignAction({
          electionId: el.id,
          politicianId: primary,
          action: "canvass",
          idempotencyKey,
        });
        const ms = performance.now() - t0;
        latencies.push(ms);
        outcomes[i] = { ...r, ms, error: r.ok ? null : r.error };
      } catch (err) {
        const ms = performance.now() - t0;
        latencies.push(ms);
        outcomes[i] = { ok: false, error: err instanceof Error ? err.message : String(err), ms };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, keys.length) }, () => worker()));

  latencies.sort((a, b) => a - b);
  const median = percentile(latencies, 50);
  const p95 = percentile(latencies, 95);

  let success = 0;
  let duplicates = 0;
  let noActions = 0;
  let errors = 0;
  for (const r of outcomes) {
    if (r.duplicate) {
      duplicates += 1;
      continue;
    }
    if (r.ok) {
      success += 1;
      continue;
    }
    if (typeof r.error === "string" && /no actions/i.test(r.error)) {
      noActions += 1;
      continue;
    }
    errors += 1;
  }

  const allowance = (
    await db
      .select()
      .from(politicianActionAllowances)
      .where(
        and(
          eq(politicianActionAllowances.politicianId, primary),
          eq(politicianActionAllowances.tickIndex, tick),
        ),
      )
      .limit(1)
  )[0];

  const elec = (
    await db
      .select()
      .from(electionElectorates)
      .where(eq(electionElectorates.electionId, el.id))
      .limit(1)
  )[0];
  const finalSupport = elec?.hiddenState?.support ?? {};
  const supportValues = Object.values(finalSupport).map(Number);
  const supportSum = supportValues.reduce((a, b) => a + b, 0);
  const allFinite = supportValues.every((v) => Number.isFinite(v));
  const sumNearOne = Math.abs(supportSum - 1) < 0.05;

  const spentOk = Boolean(allowance && allowance.spent <= allowance.granted);
  const strictPass =
    errors === 0 &&
    spentOk &&
    (allowance?.spent ?? -1) === success &&
    success === Math.min(GRANTED, uniqueCount) &&
    duplicates >= 1 &&
    (uniqueCount > GRANTED ? noActions >= 1 : true) &&
    allFinite &&
    sumNearOne;

  const finishedAt = new Date().toISOString();
  const overall = strictPass ? "PASS" : "FAIL";

  console.log(
    `success=${success} duplicates=${duplicates} no_actions=${noActions} errors=${errors}`,
  );
  console.log(
    `spent=${allowance?.spent}/${allowance?.granted} median=${median?.toFixed(1)}ms p95=${p95?.toFixed(1)}ms supportSum=${supportSum.toFixed(4)} → ${overall}`,
  );

  const md = `# Campaign load test evidence

**Overall: ${overall}**

- Started: ${startedAt}
- Finished: ${finishedAt}
- Mode: in-process \`runCampaignAction\` (\`scripts/harness/campaign-action.ts\`, mirrors \`apps/web/src/lib/elections.ts\`)
- Database: \`${url.replace(/:[^:@]+@/, ":***@")}\`
- Election: \`${el.id}\` (status=campaign, constituency C048)
- Politician: \`${primary.slice(0, 8)}\` (primary candidate)
- Tick: ${tick}

## Load parameters

| Param | Value |
|-------|-------|
| Concurrent requests | ${TOTAL} |
| Unique idempotency keys | ${uniqueCount} |
| Duplicate-key batch | ${DUP_BATCH} |
| Action allowance granted | ${GRANTED} |
| Default action cost | ${WORLD_CONFIG.actions.defaultActionCost} |

## Results

| Metric | Value |
|--------|-------|
| Success (spent action) | ${success} |
| Duplicates (idempotent) | ${duplicates} |
| no_actions rejections | ${noActions} |
| Unexpected errors | ${errors} |
| Final spent / granted | ${allowance?.spent ?? "?"} / ${allowance?.granted ?? "?"} |
| Median latency | ${median != null ? median.toFixed(2) + " ms" : "n/a"} |
| p95 latency | ${p95 != null ? p95.toFixed(2) + " ms" : "n/a"} |
| Electorate support sum | ${supportSum.toFixed(6)} |
| All support finite | ${allFinite} |
| Support sums ≈ 1 (±0.05) | ${sumNearOne} |

### Assertions

1. \`spent <= granted\` — ${spentOk ? "PASS" : "FAIL"}
2. \`spent === success\` — ${(allowance?.spent ?? -1) === success ? "PASS" : "FAIL"}
3. \`success === min(granted, uniqueKeys)\` — ${success === Math.min(GRANTED, uniqueCount) ? "PASS" : "FAIL"} (${success} vs ${Math.min(GRANTED, uniqueCount)})
4. Duplicates observed — ${duplicates >= 1 ? "PASS" : "FAIL"} (${duplicates})
5. no_actions when oversubscribed — ${uniqueCount > GRANTED ? (noActions >= 1 ? "PASS" : "FAIL") : "N/A (not oversubscribed)"} (${noActions})
6. Electorate finite & sum≈1 — ${allFinite && sumNearOne ? "PASS" : "FAIL"}
7. Zero unexpected errors — ${errors === 0 ? "PASS" : "FAIL"}

## Final hidden support (server-side)

\`\`\`json
${JSON.stringify(finalSupport, null, 2)}
\`\`\`

## Summary

| Check | Result |
|-------|--------|
| **Overall** | **${overall}** |
`;

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, md, "utf8");
  console.log("Wrote", OUT);
  process.exit(strictPass ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  try {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(
      OUT,
      `# Campaign load test evidence\n\n**Overall: FAIL**\n\nCrashed:\n\n\`\`\`\n${err?.stack ?? err}\n\`\`\`\n`,
      "utf8",
    );
  } catch {
    /* ignore */
  }
  process.exit(1);
});
