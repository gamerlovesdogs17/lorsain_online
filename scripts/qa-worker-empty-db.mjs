#!/usr/bin/env node
/**
 * Prove sim-worker survives an empty database (missing schema) without crashing.
 *
 * Creates a throwaway DB on the local embedded Postgres, starts the worker briefly,
 * asserts it stays alive and logs a schema_missing wait, then stops it.
 *
 * Usage (with `pnpm db:up` already running):
 *   node scripts/qa-worker-empty-db.mjs
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baseUrl =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain";
const emptyName = `lorsain_empty_${Date.now().toString(36)}`;
const adminUrl = baseUrl.replace(/\/[^/]+$/, "/postgres");
const emptyUrl = baseUrl.replace(/\/[^/]+$/, `/${emptyName}`);

const outPath = path.join(root, "docs/qa/phase5b/worker-empty-db.log");
fs.mkdirSync(path.dirname(outPath), { recursive: true });

const sql = postgres(adminUrl, { max: 1 });
let worker;
let exitCode = 1;

try {
  await sql.unsafe(`CREATE DATABASE ${emptyName}`);
  console.log(`[qa] empty database created: ${emptyName}`);

  const logChunks = [];
  worker = spawn(
    process.platform === "win32" ? "pnpm.cmd" : "pnpm",
    ["--filter", "@lorsain/sim-worker", "start"],
    {
      cwd: root,
      env: {
        ...process.env,
        DATABASE_URL: emptyUrl,
        NODE_ENV: "production",
        WORKER_POLL_INTERVAL_MS: "2000",
        WORKER_ID: "qa-empty-db",
      },
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
    },
  );

  const onData = (buf) => {
    const text = buf.toString();
    logChunks.push(text);
    process.stdout.write(text);
  };
  worker.stdout.on("data", onData);
  worker.stderr.on("data", onData);

  let exitedEarly = false;
  worker.on("exit", (code, signal) => {
    if (!exitedEarly && code !== null && code !== 0) {
      exitedEarly = true;
    }
    logChunks.push(`\n[qa] worker exit code=${code} signal=${signal}\n`);
  });

  // Observe for ~12s across several poll cycles.
  await new Promise((r) => setTimeout(r, 12_000));

  const log = logChunks.join("");
  fs.writeFileSync(outPath, log, "utf8");

  if (exitedEarly || (worker.exitCode !== null && worker.exitCode !== 0)) {
    throw new Error(`Worker exited while schema missing (code=${worker.exitCode})`);
  }
  if (!/schema_missing|waiting \(schema_missing\)/i.test(log)) {
    throw new Error("Worker did not log schema_missing wait state");
  }
  if (/PostgresError: relation \"world_state\" does not exist/i.test(log) && !/waiting/i.test(log)) {
    throw new Error("Unhandled world_state missing error still present without wait handling");
  }

  console.log("[qa] PASS — worker remained running against empty database");
  console.log(`[qa] log: ${outPath}`);
  exitCode = 0;
} catch (err) {
  console.error("[qa] FAIL", err);
  exitCode = 1;
} finally {
  if (worker && worker.exitCode === null) {
    worker.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 1500));
    if (worker.exitCode === null) worker.kill("SIGKILL");
  }
  try {
    await sql.unsafe(`DROP DATABASE IF EXISTS ${emptyName} WITH (FORCE)`);
  } catch {
    try {
      await sql.unsafe(`DROP DATABASE IF EXISTS ${emptyName}`);
    } catch {
      /* ignore */
    }
  }
  await sql.end({ timeout: 5 });
}

process.exit(exitCode);
