#!/usr/bin/env node
/**
 * Phase 6.2 — create/isolate QA database, migrate, seed base world + fixtures.
 * Never targets production hosts.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ADMIN_URL =
  process.env.PG_ADMIN_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain";
const QA_DB = process.env.QA_DATABASE ?? "lorsain_phase62";
// Never inherit a host .env DATABASE_URL that points at another local DB —
// Phase 6.2 QA must use the explicit isolated database name.
const QA_URL =
  process.env.QA_DATABASE_URL ??
  `postgres://lorsain:lorsain@127.0.0.1:54329/${QA_DB}`;

function assertLocal(url) {
  const u = new URL(url);
  if (!["127.0.0.1", "localhost", "::1"].includes(u.hostname)) {
    throw new Error(`Refusing non-local host ${u.hostname}`);
  }
  if (/prod|production/i.test(u.pathname)) {
    throw new Error(`Refusing production-like db name ${u.pathname}`);
  }
}

assertLocal(ADMIN_URL);
assertLocal(QA_URL);

const admin = postgres(ADMIN_URL, { max: 1 });
const exists = await admin`select 1 from pg_database where datname = ${QA_DB}`;
if (!exists[0]) {
  console.log(`Creating database ${QA_DB}…`);
  await admin.unsafe(`CREATE DATABASE ${QA_DB}`);
} else {
  console.log(`Database ${QA_DB} already exists`);
}
await admin.end({ timeout: 5 });

console.log("Migrating…", QA_URL.replace(/:[^:@/]+@/, ":***@"));
const mig = spawnSync("node", [path.join(root, "scripts/db-migrate.mjs")], {
  cwd: root,
  env: { ...process.env, DATABASE_URL: QA_URL },
  stdio: "inherit",
  shell: true,
});
if (mig.status !== 0) process.exit(mig.status ?? 1);

console.log("Seeding base world (idempotent)…");
const seed = spawnSync("pnpm", ["--filter", "@lorsain/db", "seed"], {
  cwd: root,
  env: { ...process.env, DATABASE_URL: QA_URL },
  stdio: "inherit",
  shell: true,
});
if (seed.status !== 0) {
  console.warn("Base seed exited", seed.status, "— continuing if world already present");
}

console.log("Seeding Phase 6.1/6.2 fixtures…");
const fix = spawnSync(process.execPath, [path.join(root, "scripts/seed-phase6-fixtures.mjs")], {
  cwd: root,
  env: {
    ...process.env,
    DATABASE_URL: QA_URL,
    QA_STAMP: process.env.QA_STAMP ?? "phase62_fixed",
    QA_PASSWORD: process.env.QA_PASSWORD ?? "QaPhase62-pass-32chars!!",
  },
  stdio: "inherit",
});
if (fix.status !== 0) process.exit(fix.status ?? 1);

const sql = postgres(QA_URL, { max: 1 });
const counts = {
  politicians: (await sql`select count(*)::int as n from politicians where is_npc = false`)[0].n,
  accounts: (await sql`select count(*)::int as n from accounts where username like 'qa61_%' or username like 'qa62_%'`)[0].n,
  platforms: (await sql`select count(*)::int as n from politician_policy_positions`)[0].n,
  portraits: (await sql`select count(*)::int as n from portrait_variants where is_active = true`)[0].n,
  elections: (await sql`select count(*)::int as n from elections`)[0].n,
  bills: (await sql`select count(*)::int as n from bills`)[0].n,
  messages: (await sql`select count(*)::int as n from messages`)[0].n,
  factions: (await sql`select count(*)::int as n from faction_platform_positions`)[0].n,
};
console.log(JSON.stringify({ ok: true, database: QA_DB, databaseUrl: QA_URL.replace(/:[^:@/]+@/, ":***@"), counts }, null, 2));
await sql.end({ timeout: 5 });
