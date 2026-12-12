#!/usr/bin/env node
/**
 * Integrated multiplayer-ish executive lifecycle (DB-level).
 * Presidential RCV → term record → cabinet → programme → censure → Court → NPC bill.
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = {
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain",
};

const r = spawnSync(
  process.platform === "win32" ? "pnpm.cmd" : "pnpm",
  ["--filter", "@lorsain/db", "test", "--", "src/services/executive.integrity.test.ts"],
  { cwd: root, env, encoding: "utf8", shell: true },
);
process.stdout.write(r.stdout ?? "");
process.stderr.write(r.stderr ?? "");
if (r.status !== 0) process.exit(r.status ?? 1);

console.log("PASS e2e-executive-lifecycle (executive.integrity.test.ts)");
process.exit(0);
