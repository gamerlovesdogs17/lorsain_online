#!/usr/bin/env node
/**
 * Production world initialization CLI.
 * Idempotent; never inserts QA fixtures.
 *
 *   pnpm prod:init
 *   node scripts/prod-init.mjs
 *
 * Run after migrations (`pnpm db:migrate`) and before starting web/worker.
 * See docs/PRODUCTION_INITIALIZATION.md.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadEnv() {
  const envPath = path.join(root, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!m) continue;
    if (process.env[m[1]] == null) process.env[m[1]] = m[2];
  }
}

loadEnv();
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const result = spawnSync(
  "pnpm",
  ["--filter", "@lorsain/db", "exec", "tsx", "src/seed/production-init.ts"],
  {
    cwd: root,
    env: process.env,
    stdio: "inherit",
    shell: true,
  },
);
process.exit(result.status ?? 1);
