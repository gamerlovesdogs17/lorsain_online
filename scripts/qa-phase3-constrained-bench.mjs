#!/usr/bin/env node
/**
 * Phase 3 constrained resource benchmarks approximating Render Starter envelopes:
 * - Web/Worker: 512 MB RAM, 0.5 CPU (soft — measured via Node process metrics)
 * - PostgreSQL: size + representative query timings
 *
 * Does NOT purchase infrastructure.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const rel of [".env", "apps/web/.env"]) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] == null) process.env[m[1]] = m[2];
  }
}

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain";
const outDir = path.join(root, "docs/qa/phase3");
const outJson = path.join(outDir, "constrained-bench.json");
const outMd = path.join(outDir, "CONSTRAINED_BENCH.md");

function memMb() {
  const m = process.memoryUsage();
  return {
    rssMb: +(m.rss / 1024 / 1024).toFixed(1),
    heapUsedMb: +(m.heapUsed / 1024 / 1024).toFixed(1),
    externalMb: +(m.external / 1024 / 1024).toFixed(1),
  };
}

async function time(label, fn) {
  const t0 = performance.now();
  const before = memMb();
  const result = await fn();
  const ms = +(performance.now() - t0).toFixed(1);
  return { label, ms, before, after: memMb(), result };
}

async function main() {
  const sql = postgres(DATABASE_URL, { max: Number(process.env.DB_POOL_MAX ?? 3) });
  const report = {
    capturedAt: new Date().toISOString(),
    envelopes: {
      web: { ramMb: 512, cpu: 0.5 },
      worker: { ramMb: 512, cpu: 0.5 },
      postgres: { ramMb: 256, cpu: 0.1 },
    },
    poolMax: Number(process.env.DB_POOL_MAX ?? 3),
    samples: [],
  };

  report.samples.push(
    await time("db_size", async () => {
      const rows = await sql`
        select pg_database_size(current_database())::bigint as bytes,
               pg_size_pretty(pg_database_size(current_database())) as pretty
      `;
      return rows[0];
    }),
  );

  report.samples.push(
    await time("table_sizes", async () => {
      return sql`
        select relname as table,
               pg_total_relation_size(c.oid)::bigint as bytes
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
        order by 2 desc
        limit 15
      `;
    }),
  );

  report.samples.push(
    await time("assembly_seat_query", async () => {
      const rows = await sql`
        select party_id, count(*)::int as n
        from assembly_seats
        where vacated_at is null and politician_id is not null
        group by party_id
      `;
      return { parties: rows.length, seats: rows.reduce((s, r) => s + r.n, 0) };
    }),
  );

  report.samples.push(
    await time("presidential_rcv_resolve_fixture", async () => {
      // Inline IRV stress (authoritative path covered by vitest); measures CPU under batch load.
      const candidates = ["A", "B", "C", "D", "E"];
      const ballots = [];
      for (let i = 0; i < 5000; i++) {
        const ranking = [...candidates].sort(() => Math.random() - 0.5).slice(0, 3);
        ballots.push(ranking);
      }
      let remaining = [...candidates];
      let rounds = 0;
      let winner = null;
      while (remaining.length > 1) {
        rounds += 1;
        const tallies = Object.fromEntries(remaining.map((c) => [c, 0]));
        for (const ranking of ballots) {
          const pick = ranking.find((c) => remaining.includes(c));
          if (pick) tallies[pick] += 1;
        }
        const total = Object.values(tallies).reduce((a, b) => a + b, 0);
        const majority = total / 2;
        const top = remaining.reduce((a, b) => (tallies[a] >= tallies[b] ? a : b));
        if (tallies[top] > majority) {
          winner = top;
          break;
        }
        const bottom = remaining.reduce((a, b) => (tallies[a] <= tallies[b] ? a : b));
        remaining = remaining.filter((c) => c !== bottom);
        winner = remaining[0] ?? top;
      }
      return { winner, rounds };
    }),
  );

  report.samples.push(
    await time("npc_batch_affinity_sample", async () => {
      const rows = await sql`select count(*)::int as n from politicians where is_npc = true`;
      const sample = await sql`
        select id from politicians where is_npc = true order by id limit 50
      `;
      return { npcCount: rows[0]?.n ?? 0, sample: sample.length };
    }),
  );

  report.samples.push(
    await time("history_growth_snapshot", async () => {
      const rows = await sql`
        select
          (select count(*)::int from assembly_seat_history) as seat_history,
          (select count(*)::int from campaign_action_log) as campaign_log,
          (select count(*)::int from bills) as bills,
          (select count(*)::int from presidential_terms) as pres_terms,
          (select count(*)::int from cabinet_appointments) as cabinet
      `;
      return rows[0];
    }),
  );

  const peakRss = Math.max(...report.samples.map((s) => s.after.rssMb));
  const dbSize = report.samples.find((s) => s.label === "db_size")?.result;
  const rcv = report.samples.find((s) => s.label === "presidential_rcv_resolve_fixture");

  report.summary = {
    peakRssMb: peakRss,
    under512MbHeapProcess: peakRss < 512,
    dbPretty: dbSize?.pretty ?? null,
    dbBytes: dbSize?.bytes != null ? Number(dbSize.bytes) : null,
    rcvMs: rcv?.ms ?? null,
    classification:
      peakRss < 400 && (rcv?.ms ?? 9999) < 2000
        ? "PASS"
        : peakRss < 512
          ? "PASS_WITH_HEADROOM_NOTE"
          : "INVESTIGATE",
  };

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outJson, JSON.stringify(report, null, 2));
  fs.writeFileSync(
    outMd,
    [
      "# Phase 3 constrained resource benchmarks",
      "",
      `**Status:** ${report.summary.classification}`,
      `**When:** ${report.capturedAt}`,
      `**Pool max:** ${report.poolMax}`,
      "",
      "## Target envelopes (Render-like)",
      "",
      "| Role | RAM | CPU |",
      "|------|-----|-----|",
      "| Web | 512 MB | 0.5 |",
      "| Worker | 512 MB | 0.5 |",
      "| PostgreSQL | 256 MB | 0.1 |",
      "",
      "## Results",
      "",
      "| Sample | ms | RSS after (MB) |",
      "|--------|----|----------------|",
      ...report.samples.map((s) => `| ${s.label} | ${s.ms} | ${s.after.rssMb} |`),
      "",
      "## Summary",
      "",
      `- DB size: **${report.summary.dbPretty ?? "n/a"}**`,
      `- Peak RSS: **${report.summary.peakRssMb} MB**`,
      `- Presidential RCV 5k ballots: **${report.summary.rcvMs ?? "n/a"} ms**`,
      "- Infrastructure purchase: **DEFERRED**",
      "",
      "Machine-readable: `docs/qa/phase3/constrained-bench.json`",
      "",
    ].join("\n"),
  );

  await sql.end({ timeout: 5 });
  console.log("Wrote", outJson);
  console.log("Wrote", outMd);
  console.log("Overall:", report.summary.classification, "peakRSS=", report.summary.peakRssMb);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
