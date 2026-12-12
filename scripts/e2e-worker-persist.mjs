#!/usr/bin/env node
/** Worker + persistence smoke: enqueue command, run one worker tick, verify done + tick advance. */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain";
const sql = postgres(url, { max: 2 });

const key = `worker_e2e_${Date.now()}`;

const before = await sql`select tick_index from world_state limit 1`;
const tick0 = before[0]?.tick_index ?? 0;

await sql`
  insert into sim_commands (type, idempotency_key, payload, status)
  values ('noop_test', ${key}, ${sql.json({})}, 'pending')
`;

const worker = spawn(
  "pnpm",
  ["--filter", "@lorsain/sim-worker", "exec", "tsx", "src/index.ts"],
  {
    cwd: root,
    env: { ...process.env, DATABASE_URL: url, WORKER_INTERVAL_MS: "60000" },
    shell: true,
  },
);

await new Promise((r) => setTimeout(r, 4000));
worker.kill("SIGINT");

const cmd = await sql`select status from sim_commands where idempotency_key = ${key}`;
const after = await sql`select tick_index from world_state limit 1`;
await sql.end({ timeout: 1 });

const ok = cmd[0]?.status === "done" && Number(after[0]?.tick_index) >= Number(tick0) + 1;
console.log(
  JSON.stringify(
    {
      ok,
      commandStatus: cmd[0]?.status,
      tickBefore: tick0,
      tickAfter: after[0]?.tick_index,
    },
    null,
    2,
  ),
);
process.exit(ok ? 0 : 1);
