#!/usr/bin/env node
/**
 * Campaign load test — 500 concurrent runCampaignAction calls.
 *
 * Stresses the real mutation path in apps/web/src/lib/elections.ts
 * (idempotency claim → atomic action spend → electorate update).
 *
 * Uses the main DATABASE_URL by default (fixtures are timestamp-scoped and
 * do not wipe world_state). Prefer a throwaway DB via DATABASE_URL_LOAD if set.
 *
 * Correctness vs performance are reported separately.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stamp = Date.now();
const CONCURRENCY = 500;
const POLITICIANS = 50;
const GRANTED = 5; // → max 250 successful spends
const ACTIONS = ["canvass", "rally", "advertise", "fundraise", "issue_position"];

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

const url =
  process.env.DATABASE_URL_LOAD ??
  process.env.DATABASE_URL ??
  "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain";

const reportPath = path.join(root, "docs/qa/phase2/final/CAMPAIGN_LOAD.md");
const planPath = path.join(root, "docs/qa/phase2/final/_campaign_plan.json");
const resultPath = path.join(root, "docs/qa/phase2/final/_campaign_result.json");

async function main() {
  console.log("Campaign load test (500 concurrent)");
  console.log("DB:", url.replace(/:[^:@]+@/, ":***@"));

  const sql = postgres(url, { max: 8 });

  try {
    const ws = await sql`select tick_index from world_state limit 1`;
    if (!ws[0]) throw new Error("world_state missing — seed DB first");
    const tick = Number(ws[0].tick_index);

    let office = (await sql`select id from offices where office_type = 'assembly_member' limit 1`)[0];
    if (!office) {
      office = (
        await sql`
          insert into offices (name, office_type, jurisdiction, is_elected, term_length_months)
          values ('Member of the National Assembly', 'assembly_member', 'national', true, 48)
          returning id
        `
      )[0];
    }

    // Create / reuse load-test politicians (human-flagged for account-like validity)
    const pols = [];
    for (let i = 0; i < POLITICIANS; i++) {
      const slug = `load-camp-${stamp}-${i}`;
      const row = await sql`
        insert into politicians (full_name, slug, is_npc, home_constituency_id, background_archetype)
        values (${`Load Candidate ${i}`}, ${slug}, false, 'C006', 'community_organizer')
        returning id
      `;
      pols.push(row[0].id);
    }

    const now = new Date();
    const el = await sql`
      insert into elections (office_id, election_type, constituency_id, scheduled_at, status, sim_seed)
      values (
        ${office.id},
        'assembly_stv_constituency',
        'C006',
        ${new Date(now.getTime() + 86_400_000)},
        'campaign',
        ${800000 + (stamp % 100000)}
      )
      returning id
    `;
    const electionId = el[0].id;

    // Wide-open campaign window
    await sql`
      insert into election_windows (
        election_id, filing_opens_at, filing_closes_at, campaign_opens_at, campaign_closes_at,
        voting_opens_at, voting_closes_at, title, seats
      ) values (
        ${electionId},
        ${new Date(now.getTime() - 3600_000)},
        ${new Date(now.getTime() - 1800_000)},
        ${new Date(now.getTime() - 1700_000)},
        ${new Date(now.getTime() + 86_400_000)},
        ${new Date(now.getTime() + 86_400_000)},
        ${new Date(now.getTime() + 2 * 86_400_000)},
        ${`Load campaign 500 ${stamp}`},
        1
      )
    `;

    const support = Object.fromEntries(pols.map((id) => [id, 1 / pols.length]));
    await sql`
      insert into election_electorates (election_id, constituency_id, hidden_state)
      values (${electionId}, 'C006', ${sql.json({
        support,
        salience: 0.55,
        seed: 42,
      })})
    `;

    for (const pid of pols) {
      await sql`insert into candidacies (election_id, politician_id) values (${electionId}, ${pid})`;
      await sql`
        insert into politician_action_allowances (politician_id, tick_index, granted, spent)
        values (${pid}, ${tick}, ${GRANTED}, 0)
        on conflict do nothing
      `;
      // If conflict (already had allowance), reset spent for this harness
      await sql`
        update politician_action_allowances
        set granted = ${GRANTED}, spent = 0, updated_at = now()
        where politician_id = ${pid} and tick_index = ${tick}
      `;
    }

    // Snapshot electorate before
    const elecBefore = await sql`
      select hidden_state from election_electorates where election_id = ${electionId}
    `;
    const supportBefore = { ...(elecBefore[0].hidden_state?.support ?? {}) };

    /**
     * Build 500 requests:
     *  - 250 unique first-try keys across 50 pols × 5 actions (expect success)
     *  - 100 deliberate duplicates of the first 100 success keys (expect duplicate)
     *  - 150 extra unique keys that will overspend (expect resource limit)
     */
    const items = [];
    const successKeys = [];

    for (let i = 0; i < POLITICIANS; i++) {
      for (let a = 0; a < GRANTED; a++) {
        const key = randomUUID();
        successKeys.push(key);
        items.push({
          electionId,
          politicianId: pols[i],
          action: ACTIONS[a % ACTIONS.length],
          idempotencyKey: key,
          expect: "success",
        });
      }
    }
    // 250 so far

    for (let i = 0; i < 100; i++) {
      items.push({
        electionId,
        politicianId: pols[i % POLITICIANS],
        action: ACTIONS[i % ACTIONS.length],
        idempotencyKey: successKeys[i], // duplicate
        expect: "duplicate",
      });
    }
    // 350

    for (let i = 0; i < 150; i++) {
      items.push({
        electionId,
        politicianId: pols[i % POLITICIANS],
        action: ACTIONS[(i + 2) % ACTIONS.length],
        idempotencyKey: randomUUID(),
        expect: "limit",
      });
    }
    // 500

    // Shuffle to maximize contention
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }

    if (items.length !== CONCURRENCY) {
      throw new Error(`plan size ${items.length} !== ${CONCURRENCY}`);
    }

    fs.mkdirSync(path.dirname(planPath), { recursive: true });
    fs.writeFileSync(planPath, JSON.stringify({ electionId, items }, null, 2), "utf8");

    console.log(`Plan: ${items.length} requests · election=${electionId.slice(0, 8)} · pols=${POLITICIANS}`);

    const run = spawnSync(
      "pnpm",
      ["exec", "tsx", "--tsconfig", "tsconfig.json", "scripts/load-campaign-runner.ts"],
      {
        cwd: path.join(root, "apps/web"),
        env: {
          ...process.env,
          DATABASE_URL: url,
          LOAD_PLAN_PATH: planPath,
          LOAD_RESULT_PATH: resultPath,
        },
        encoding: "utf8",
        shell: true,
        timeout: 600_000,
      },
    );

    if (run.stdout) console.log(run.stdout);
    if (run.status !== 0 && !fs.existsSync(resultPath)) {
      console.error(run.stderr || run.stdout);
      throw new Error(`campaign runner exited ${run.status}`);
    }
    if (run.status !== 0) {
      console.warn(`campaign runner exit status=${run.status}; using result file`);
    }

    const result = JSON.parse(fs.readFileSync(resultPath, "utf8"));

    // DB consistency checks
    const allowances = await sql`
      select politician_id, granted, spent
      from politician_action_allowances
      where tick_index = ${tick} and politician_id = any(${pols})
    `;
    const overspent = allowances.filter((a) => a.spent > a.granted);
    const totalSpent = allowances.reduce((s, a) => s + Number(a.spent), 0);
    const totalGranted = allowances.reduce((s, a) => s + Number(a.granted), 0);

    const logCount = await sql`
      select count(*)::int as n from campaign_action_log where election_id = ${electionId}
    `;
    const uniqueKeys = await sql`
      select count(distinct idempotency_key)::int as n
      from campaign_action_log where election_id = ${electionId}
    `;

    const elecAfter = await sql`
      select hidden_state from election_electorates where election_id = ${electionId}
    `;
    const supportAfter = elecAfter[0].hidden_state?.support ?? {};

    // Electorate should have changed for successful campaigns
    let supportDelta = 0;
    for (const pid of pols) {
      supportDelta += Math.abs((supportAfter[pid] ?? 0) - (supportBefore[pid] ?? 0));
    }

    const correctness = {
      noOverspend: overspent.length === 0,
      spentEqualsLog: totalSpent === Number(logCount[0].n),
      uniqueKeysMatchLog: Number(uniqueKeys[0].n) === Number(logCount[0].n),
      spentWithinGrant: totalSpent <= totalGranted,
      electorateUpdated: supportDelta > 0.001,
      unexpectedErrors: result.unexpectedErrorCount === 0,
      // Under full concurrency, success count should equal totalSpent (each success spends 1)
      successMatchesSpend: result.successCount === totalSpent,
    };

    const correctnessPass = Object.values(correctness).every(Boolean);

    // Performance (informational — not a hard fail unless catastrophic)
    const perf = {
      medianMs: result.latencyMs.median,
      p95Ms: result.latencyMs.p95,
      wallMs: result.wallMs,
      throughputRps: result.total / (result.wallMs / 1000),
    };
    const perfAcceptable = perf.p95Ms < 30_000 && perf.wallMs < 180_000;

    const expectedSuccess = POLITICIANS * GRANTED; // 250
    const successBandOk =
      result.successCount >= expectedSuccess - 5 && result.successCount <= expectedSuccess;

    const overallCorrectness = correctnessPass && successBandOk ? "PASS" : "FAIL";
    const overallPerf = perfAcceptable ? "PASS" : "FAIL";
    const overall = overallCorrectness === "PASS" ? "PASS" : "FAIL";

    const md = `# Campaign load test (500 concurrent) — Phase 2 evidence

**Overall correctness:** ${overallCorrectness}  
**Overall performance:** ${overallPerf}  
**Combined gate (correctness-first):** ${overall}  
**When:** ${new Date().toISOString()}  
**Database:** \`${url.replace(/:[^:@]+@/, ":***@")}\`  
**Mutation path:** \`apps/web/src/lib/elections.ts\` → \`runCampaignAction\` (via \`apps/web/scripts/load-campaign-runner.ts\`)

## Commands used

\`\`\`powershell
# Ensure DB is migrated + seeded
$env:DATABASE_URL = "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain"
# optional isolated override: $env:DATABASE_URL_LOAD = "..."

node scripts/load-campaign-500.mjs
\`\`\`

## Setup

| Parameter | Value |
|-----------|-------|
| Concurrent requests | ${CONCURRENCY} |
| Test politicians | ${POLITICIANS} |
| Actions granted / politician | ${GRANTED} |
| Max successful spends | ${expectedSuccess} |
| Planned duplicates | 100 |
| Planned overspend attempts | 150 |
| Election | \`${electionId}\` |
| Tick index | ${tick} |

## Request mix

1. **250** unique campaign actions (50 pols × 5) — expect success  
2. **100** retries with identical idempotency keys — expect duplicate short-circuit  
3. **150** additional unique actions after allowance exhausted — expect resource-limit rejection  

All fired via \`Promise.all\` (true concurrent start).

## Results — counts

| Metric | Value |
|--------|-------|
| Total requests | ${result.total} |
| Successful spends | ${result.successCount} |
| Duplicate acknowledgements | ${result.duplicateCount} |
| Resource-limit rejections | ${result.resourceLimitCount} |
| Unexpected errors | ${result.unexpectedErrorCount} |
| Wall clock | ${result.wallMs.toFixed(1)} ms |

${
  result.unexpectedErrorCount
    ? `### Unexpected errors (sample)\n\n\`\`\`json\n${JSON.stringify(result.unexpectedErrors, null, 2)}\n\`\`\`\n`
    : ""
}

## Results — latency (performance)

| Metric | ms |
|--------|-----|
| min | ${result.latencyMs.min.toFixed(2)} |
| median | ${result.latencyMs.median.toFixed(2)} |
| P95 | ${result.latencyMs.p95.toFixed(2)} |
| max | ${result.latencyMs.max.toFixed(2)} |
| throughput | ${perf.throughputRps.toFixed(1)} req/s |

Performance gate: P95 < 30s and wall < 180s → **${overallPerf}**

## Results — DB consistency (correctness)

| Check | Status | Detail |
|-------|--------|--------|
| No resource overspend | ${correctness.noOverspend ? "PASS" : "FAIL"} | overspent rows=${overspent.length} |
| spent ≤ granted (aggregate) | ${correctness.spentWithinGrant ? "PASS" : "FAIL"} | spent=${totalSpent} granted=${totalGranted} |
| campaign_action_log rows = total spent | ${correctness.spentEqualsLog ? "PASS" : "FAIL"} | log=${logCount[0].n} spent=${totalSpent} |
| unique idempotency keys = log rows | ${correctness.uniqueKeysMatchLog ? "PASS" : "FAIL"} | unique=${uniqueKeys[0].n} |
| Electorate support updated | ${correctness.electorateUpdated ? "PASS" : "FAIL"} | L1Δ=${supportDelta.toFixed(6)} |
| No unexpected errors | ${correctness.unexpectedErrors ? "PASS" : "FAIL"} | count=${result.unexpectedErrorCount} |
| successCount matches spent | ${correctness.successMatchesSpend ? "PASS" : "FAIL"} | success=${result.successCount} spent=${totalSpent} |
| Success count near ${expectedSuccess} | ${successBandOk ? "PASS" : "FAIL"} | got ${result.successCount} |

## Correctness vs performance

| Dimension | Verdict | Notes |
|-----------|---------|-------|
| **Correctness** | **${overallCorrectness}** | Overspend prevention, idempotency, electorate updates, no lost/extra spends |
| **Performance** | **${overallPerf}** | Median ${perf.medianMs.toFixed(1)}ms · P95 ${perf.p95Ms.toFixed(1)}ms · wall ${perf.wallMs.toFixed(0)}ms |

Performance findings do **not** override correctness. A slow but correct run remains correctness PASS.

## Notes

- Uses real \`runCampaignAction\` (atomic idempotency insert + conditional spend + \`applyCampaignEffect\`).
- Not an HTTP/auth soak — focuses on mutation correctness under concurrency (same DB path as the API route).
- Fixtures are stamp-scoped politicians/election; safe to leave in DB.
`;

    fs.writeFileSync(reportPath, md, "utf8");
    console.log(`Wrote ${reportPath}`);

    fs.writeFileSync(
      path.join(root, "docs/qa/phase2/final/_campaign_load_summary.json"),
      JSON.stringify(
        {
          overall,
          overallCorrectness,
          overallPerf,
          metrics: {
            total: result.total,
            successCount: result.successCount,
            duplicateCount: result.duplicateCount,
            resourceLimitCount: result.resourceLimitCount,
            unexpectedErrorCount: result.unexpectedErrorCount,
            totalSpent,
            totalGranted,
            supportDelta,
            latencyMs: result.latencyMs,
            wallMs: result.wallMs,
            throughputRps: perf.throughputRps,
          },
          correctness,
          electionId,
          ranAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      "utf8",
    );

    console.log(
      JSON.stringify(
        {
          overall,
          overallCorrectness,
          overallPerf,
          successCount: result.successCount,
          duplicateCount: result.duplicateCount,
          resourceLimitCount: result.resourceLimitCount,
          unexpectedErrorCount: result.unexpectedErrorCount,
          totalSpent,
          latencyMs: result.latencyMs,
        },
        null,
        2,
      ),
    );

    process.exit(overall === "PASS" ? 0 : 1);
  } finally {
    await sql.end({ timeout: 2 });
  }
}

main().catch((err) => {
  console.error(err);
  const md = `# Campaign load test (500 concurrent) — Phase 2 evidence

**Overall:** BLOCKED  
**When:** ${new Date().toISOString()}  
**Reason:** ${err instanceof Error ? err.message : String(err)}
`;
  try {
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, md, "utf8");
  } catch {
    /* ignore */
  }
  process.exit(1);
});
