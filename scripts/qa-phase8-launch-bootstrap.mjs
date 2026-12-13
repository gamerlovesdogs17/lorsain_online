/**
 * Phase 8 — isolated launched QA world (never production).
 * Creates lorsain_phase8_launch, migrates, seeds, fixtures, then sets officialStartedAt.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ADMIN_URL = process.env.PG_ADMIN_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain";
const QA_DB = process.env.QA_LAUNCH_DATABASE ?? "lorsain_phase8_launch";
const QA_URL =
  process.env.QA_LAUNCH_DATABASE_URL ?? `postgres://lorsain:lorsain@127.0.0.1:54329/${QA_DB}`;
const STAMP = process.env.QA_LAUNCH_STAMP ?? "phase8_launch";

function assertLocal(url) {
  const u = new URL(url);
  if (!["127.0.0.1", "localhost", "::1"].includes(u.hostname)) {
    throw new Error(`Refusing non-local host ${u.hostname}`);
  }
  if (/prod|production/i.test(u.pathname + u.hostname)) {
    throw new Error(`Refusing production-like target ${u.pathname}`);
  }
}

assertLocal(ADMIN_URL);
assertLocal(QA_URL);
console.log(JSON.stringify({ action: "bootstrap_launched_qa", database: QA_DB, stamp: STAMP }));

const admin = postgres(ADMIN_URL, { max: 1 });
const exists = await admin`select 1 from pg_database where datname = ${QA_DB}`;
if (!exists[0]) {
  console.log(`Creating ${QA_DB}…`);
  await admin.unsafe(`CREATE DATABASE "${QA_DB}"`);
} else {
  console.log(`Database ${QA_DB} already exists`);
}
await admin.end({ timeout: 5 });

const mig = spawnSync("node", [path.join(root, "scripts/db-migrate.mjs")], {
  cwd: root,
  env: { ...process.env, DATABASE_URL: QA_URL },
  stdio: "inherit",
  shell: true,
});
if (mig.status !== 0) process.exit(mig.status ?? 1);

const seed = spawnSync("pnpm", ["--filter", "@lorsain/db", "seed"], {
  cwd: root,
  env: {
    ...process.env,
    DATABASE_URL: QA_URL,
    NODE_ENV: "development",
    ALLOW_QA_SEED: "1",
  },
  stdio: "inherit",
  shell: true,
});
if (seed.status !== 0) {
  console.warn("Base seed exited", seed.status, "— continuing if world present");
}

const fix = spawnSync(process.execPath, [path.join(root, "scripts/seed-phase6-fixtures.mjs")], {
  cwd: root,
  env: {
    ...process.env,
    DATABASE_URL: QA_URL,
    NODE_ENV: "development",
    QA_STAMP: STAMP,
    QA_PASSWORD: process.env.QA_PASSWORD ?? "QaPhase62-pass-32chars!!",
  },
  stdio: "inherit",
});
if (fix.status !== 0) process.exit(fix.status ?? 1);

const sql = postgres(QA_URL, { max: 1 });
const worlds = await sql`select id, metadata from world_state limit 1`;
if (!worlds[0]) throw new Error("No world_state row after seed");
const meta = { ...(worlds[0].metadata ?? {}) };
const nowIso = new Date().toISOString();
if (!meta.officialStartedAt) meta.officialStartedAt = nowIso;
meta.paused = false;
meta.pausedAt = null;
meta.pauseReason = null;
meta.deadlineFreeze = {};
meta.phase8LaunchCertAt = nowIso;
meta.phase8LaunchDatabase = QA_DB;
await sql`update world_state set metadata = ${sql.json(meta)} where id = ${worlds[0].id}`;

const timing = await sql`select metadata->>'officialStartedAt' as started, metadata->>'paused' as paused from world_state limit 1`;
const counts = {
  politicians: (await sql`select count(*)::int as n from politicians`)[0].n,
  accounts: (await sql`select count(*)::int as n from accounts`)[0].n,
  assemblySeats: (await sql`select count(*)::int as n from assembly_seats where vacated_at is null and politician_id is not null`)[0].n,
};
console.log(
  JSON.stringify(
    {
      ok: true,
      database: QA_DB,
      databaseUrl: QA_URL.replace(/:[^:@/]+@/, ":***@"),
      officialStartedAt: timing[0]?.started,
      paused: timing[0]?.paused,
      counts,
      note: "Isolated launched QA — do not point production workers here",
    },
    null,
    2,
  ),
);
await sql.end({ timeout: 5 });
