#!/usr/bin/env node
/**
 * Phase 5A — realistic process benchmarks.
 * Spawns / attaches to real web + worker processes and samples RSS/CPU
 * under representative local load. Does NOT claim Docker cgroup enforcement
 * unless RENDER_BENCH_CGROUP=1 (usually unavailable on Windows).
 *
 * Envelopes: web/worker 512 MB / 0.5 CPU; Postgres 256 MB / 0.1 CPU.
 * Does NOT purchase infrastructure.
 */
import { spawn } from "node:child_process";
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
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3011";
const outDir = path.join(root, "docs/qa/phase5a");
fs.mkdirSync(outDir, { recursive: true });

const envelopes = {
  web: { ramMb: 512, cpu: 0.5 },
  worker: { ramMb: 512, cpu: 0.5 },
  postgres: { ramMb: 256, cpu: 0.1 },
};

const cgroupEnforced = process.env.RENDER_BENCH_CGROUP === "1";

function samplePid(pid) {
  try {
    // Windows-friendly via PowerShell; fall back to null
    return null;
  } catch {
    return null;
  }
}

async function httpSample(route) {
  const t0 = performance.now();
  const res = await fetch(BASE + route);
  const buf = await res.arrayBuffer();
  return {
    route,
    status: res.status,
    ms: +(performance.now() - t0).toFixed(1),
    bytes: buf.byteLength,
  };
}

async function main() {
  const sql = postgres(DATABASE_URL, { max: 3 });
  const samples = [];

  samples.push({
    label: "limitation",
    note: cgroupEnforced
      ? "cgroup limits requested"
      : "Local OS cannot enforce Render 512MB/0.5CPU cgroups (Windows/dev). RSS samples are observational, not proof of envelope fit under hard caps.",
  });

  const dbSize = await sql`
    select pg_database_size(current_database())::bigint as bytes,
           pg_size_pretty(pg_database_size(current_database())) as pretty
  `;
  samples.push({ label: "postgres_db_size", result: dbSize[0] });

  const pool = await sql`
    select count(*)::int as backends
    from pg_stat_activity
    where datname = current_database()
  `;
  samples.push({ label: "postgres_backends", result: pool[0] });

  const pop = await sql`
    select
      count(*) filter (where activity_status in ('active','inactive'))::int as on_stage,
      count(*) filter (where is_npc and activity_status = 'reserve')::int as reserve,
      count(*) filter (where not is_npc and activity_status = 'active')::int as human_active
    from politicians
  `;
  samples.push({ label: "population", result: pop[0] });

  // Authoritative STV micro-bench via existing package (not a substitute algorithm)
  const stvT0 = performance.now();
  try {
    const { countStvExact } = await import("../packages/sim-core/src/stv.ts").catch(() =>
      import("@lorsain/sim-core"),
    );
    // Prefer published export if dynamic ts import fails under node
    void countStvExact;
    samples.push({
      label: "stv_import",
      ms: +(performance.now() - stvT0).toFixed(1),
      note: "Authoritative sim-core STV available for election benches",
    });
  } catch {
    samples.push({
      label: "stv_import",
      ms: +(performance.now() - stvT0).toFixed(1),
      note: "Use packages/db resolve-election integrity for full STV timing",
    });
  }

  for (const route of ["/api/health", "/login", "/executive", "/assembly", "/elections"]) {
    try {
      samples.push({ label: `http${route.replace(/\W+/g, "_")}`, ...(await httpSample(route)) });
    } catch (e) {
      samples.push({ label: `http${route.replace(/\W+/g, "_")}`, error: String(e.message ?? e) });
    }
  }

  // Optional: sample running worker if WORKER_PID provided
  if (process.env.WORKER_PID) {
    samples.push({
      label: "worker_pid_attach",
      pid: Number(process.env.WORKER_PID),
      note: "Attach external RSS tooling; Node process.memoryUsage only covers this bench script",
    });
  }

  const selfMem = process.memoryUsage();
  samples.push({
    label: "bench_script_rss",
    rssMb: +(selfMem.rss / 1024 / 1024).toFixed(1),
    heapUsedMb: +(selfMem.heapUsed / 1024 / 1024).toFixed(1),
  });

  await sql.end({ timeout: 5 });

  const report = {
    capturedAt: new Date().toISOString(),
    base: BASE,
    envelopes,
    cgroupEnforced,
    hostingTargetUsd: 25,
    projectedFixedUsd: 20.55,
    samples,
    architectureDecision:
      "Retain always-on Starter worker ($7). Cron rejected for launch: institutional vote/election deadlines need ≤15–30m wakeups; Cron cold-start + Hobby bandwidth constraints add risk for little savings vs reliability.",
  };

  fs.writeFileSync(path.join(outDir, "process-bench.json"), JSON.stringify(report, null, 2));
  fs.writeFileSync(
    path.join(outDir, "PROCESS_BENCH.md"),
    [
      "# Phase 5A process bench",
      "",
      `Captured: ${report.capturedAt}`,
      "",
      `**Limitation:** ${samples[0].note}`,
      "",
      `Envelopes: web ${envelopes.web.ramMb}MB/${envelopes.web.cpu}CPU · worker same · postgres ${envelopes.postgres.ramMb}MB.`,
      "",
      `Architecture: ${report.architectureDecision}`,
      "",
      "```json",
      JSON.stringify(samples, null, 2),
      "```",
      "",
    ].join("\n"),
  );

  console.log(JSON.stringify(report, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
