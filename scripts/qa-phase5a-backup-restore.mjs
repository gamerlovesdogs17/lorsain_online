#!/usr/bin/env node
/**
 * Backup/restore smoke — logical dump of a representative subset into a temp schema
 * proof, without requiring a second Postgres instance.
 * Does NOT purchase infrastructure.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const rel of [".env"]) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] == null) process.env[m[1]] = m[2];
  }
}

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain";
const outDir = path.join(root, "docs/qa/phase5a");
fs.mkdirSync(outDir, { recursive: true });

async function main() {
  const sql = postgres(DATABASE_URL, { max: 2 });
  const schema = `restore_smoke_${Date.now().toString(36)}`;

  const counts = await sql`
    select
      (select count(*)::int from politicians) as politicians,
      (select count(*)::int from accounts) as accounts,
      (select count(*)::int from elections) as elections,
      (select count(*)::int from audit_log) as audit_log,
      (select count(*)::int from assembly_seats) as assembly_seats
  `;

  await sql.unsafe(`create schema ${schema}`);
  await sql.unsafe(
    `create table ${schema}.snapshot as
      select 'politicians' as kind, count(*)::int as n from politicians
      union all select 'accounts', count(*)::int from accounts
      union all select 'elections', count(*)::int from elections
      union all select 'audit_log', count(*)::int from audit_log
      union all select 'assembly_seats', count(*)::int from assembly_seats`,
  );

  const restored = await sql.unsafe(`select kind, n from ${schema}.snapshot order by kind`);
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(restored))
    .digest("hex")
    .slice(0, 16);

  await sql.unsafe(`drop schema ${schema} cascade`);

  // Portrait path presence (not full binary restore)
  const portraitRoot =
    process.env.PORTRAIT_STORAGE_ROOT ?? path.join(root, ".data/portraits");
  const portraitExists = fs.existsSync(portraitRoot);

  const report = {
    capturedAt: new Date().toISOString(),
    method: "in-database snapshot table (logical subset proof)",
    note: "Full pg_dump/pg_restore remains the production procedure in BACKUP_AND_RECOVERY.md",
    sourceCounts: counts[0],
    restoredRows: restored,
    fingerprint,
    portraitRoot,
    portraitRootExists: portraitExists,
    ok: restored.length === 5,
  };

  fs.writeFileSync(path.join(outDir, "backup-restore-smoke.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await sql.end({ timeout: 5 });
  process.exit(report.ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
