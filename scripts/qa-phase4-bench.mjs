#!/usr/bin/env node
/**
 * Phase 4 representative benches under Render ~$25/mo envelopes.
 * Soft targets: web/worker 512MB / 0.5 CPU; Postgres 256MB.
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
const BASE = process.env.BASE_URL ?? process.env.E2E_BASE_URL ?? "http://127.0.0.1:3011";
const outDir = path.join(root, "docs/qa/phase4");
fs.mkdirSync(outDir, { recursive: true });

function memMb() {
  const m = process.memoryUsage();
  return {
    rssMb: +(m.rss / 1024 / 1024).toFixed(1),
    heapUsedMb: +(m.heapUsed / 1024 / 1024).toFixed(1),
  };
}

async function time(label, fn) {
  const t0 = performance.now();
  const before = memMb();
  let result;
  let error;
  try {
    result = await fn();
  } catch (e) {
    error = String(e.message ?? e);
  }
  return {
    label,
    ms: +(performance.now() - t0).toFixed(1),
    before,
    after: memMb(),
    result,
    error,
    ok: !error,
  };
}

async function main() {
  const sql = postgres(DATABASE_URL, { max: Number(process.env.DB_POOL_MAX ?? 3) });
  const samples = [];

  samples.push(
    await time("db_size", async () => {
      const rows = await sql`
        select pg_database_size(current_database())::bigint as bytes,
               pg_size_pretty(pg_database_size(current_database())) as pretty
      `;
      return rows[0];
    }),
  );

  samples.push(
    await time("population_counts", async () => {
      return (
        await sql`
        select
          count(*) filter (where is_npc = false and activity_status = 'active')::int as human_active,
          count(*) filter (where is_npc = true and activity_status = 'active')::int as npc_active,
          count(*) filter (where is_npc = true and activity_status = 'reserve')::int as npc_reserve,
          count(*) filter (where activity_status = 'retired')::int as retired
        from politicians
      `
      )[0];
    }),
  );

  samples.push(
    await time("national_cycle_lookup", async () => {
      return sql`
        select result_summary->>'nationalCycleId' as cycle_id, count(*)::int as n
        from elections
        where election_type = 'assembly_stv_constituency'
          and result_summary ? 'nationalCycleId'
        group by 1
        order by min(scheduled_at) desc nulls last
        limit 5
      `;
    }),
  );

  samples.push(
    await time("messages_inbox_shape", async () => {
      return (
        await sql`
        select count(*)::int as messages,
               count(*) filter (where read_at is null)::int as unread
        from messages
      `
      )[0];
    }),
  );

  samples.push(
    await time("notifications_recent", async () => {
      return (
        await sql`
        select count(*)::int as n
        from notifications
        where created_at > now() - interval '7 days'
      `
      )[0];
    }),
  );

  for (const route of ["/executive", "/elections", "/assembly", "/create", "/login"]) {
    samples.push(
      await time(`http_ttfb${route.replace(/\W+/g, "_")}`, async () => {
        const t0 = performance.now();
        const res = await fetch(BASE + route);
        const ttfb = +(performance.now() - t0).toFixed(1);
        const buf = await res.arrayBuffer();
        return {
          status: res.status,
          ttfbMs: ttfb,
          bytes: buf.byteLength,
        };
      }),
    );
  }

  await sql.end({ timeout: 5 });

  const hosting = {
    targetUsdPerMonth: 25,
    preferred: "Render-only",
    referencePhase3Usd: 20.55,
    envelopes: {
      web: { ramMb: 512, cpu: 0.5 },
      worker: { ramMb: 512, cpu: 0.5 },
      postgres: { ramMb: 256, cpu: 0.1 },
    },
    note: "Local representative timings; no purchase performed.",
  };

  const report = {
    capturedAt: new Date().toISOString(),
    base: BASE,
    hosting,
    samples,
    passed: samples.every((s) => s.ok),
  };

  fs.writeFileSync(path.join(outDir, "constrained-bench.json"), JSON.stringify(report, null, 2));

  const md = [
    "# Phase 4 constrained bench",
    "",
    `Captured: ${report.capturedAt}`,
    "",
    `Hosting constraint: ≤ $${hosting.targetUsdPerMonth}/mo Render-only (reference Phase 3 ~$${hosting.referencePhase3Usd}). **No purchase.**`,
    "",
    "| Sample | ms | ok | notes |",
    "| --- | ---: | --- | --- |",
    ...samples.map((s) => {
      const note =
        s.error ??
        (s.result && typeof s.result === "object"
          ? JSON.stringify(s.result).slice(0, 120)
          : "");
      return `| ${s.label} | ${s.ms} | ${s.ok ? "yes" : "no"} | ${note.replace(/\|/g, "/")} |`;
    }),
    "",
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "CONSTRAINED_BENCH.md"), md);

  console.log(JSON.stringify(report, null, 2));
  process.exit(report.passed ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
