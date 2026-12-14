#!/usr/bin/env node
/**
 * Thin wrapper — implementation lives in packages/db for workspace imports.
 * Prefer: pnpm sim:headless -- --months=N --seed=NAME
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const result = spawnSync(
  "pnpm",
  ["--filter", "@lorsain/db", "exec", "tsx", "src/scripts/run-headless.ts", ...process.argv.slice(2)],
  { cwd: root, env: process.env, stdio: "inherit", shell: true },
);
process.exit(result.status ?? 1);
