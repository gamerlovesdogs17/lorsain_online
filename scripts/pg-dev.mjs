#!/usr/bin/env node
/**
 * Local isolated PostgreSQL 16 via embedded-postgres (real binaries).
 * No Docker / admin install required. Data: .data/pg (gitignored).
 *
 *   pnpm db:up      — start (foreground; keep terminal open)
 *   pnpm db:down    — stop
 *   pnpm db:status  — print connection info
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, ".data", "pg");
const metaFile = path.join(root, ".data", "pg-dev.json");

const PORT = Number(process.env.PG_DEV_PORT ?? 54329);
const USER = process.env.PG_DEV_USER ?? "lorsain";
const PASSWORD = process.env.PG_DEV_PASSWORD ?? "lorsain";
const DATABASE = process.env.PG_DEV_DATABASE ?? "lorsain";
const connectionUrl = `postgres://${USER}:${PASSWORD}@127.0.0.1:${PORT}/${DATABASE}`;

function createPg() {
  return new EmbeddedPostgres({
    databaseDir: dataDir,
    user: USER,
    password: PASSWORD,
    port: PORT,
    persistent: true,
    autoRehydrateSymlinks: true,
  });
}

function alreadyInitialized() {
  return fs.existsSync(path.join(dataDir, "PG_VERSION"));
}

async function start() {
  fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  const pg = createPg();

  if (!alreadyInitialized()) {
    console.log(`Initialising cluster at ${dataDir} …`);
    await pg.initialise();
  } else {
    console.log(`Using existing cluster at ${dataDir}`);
  }

  console.log(`Starting PostgreSQL on 127.0.0.1:${PORT} …`);
  await pg.start();

  try {
    await pg.createDatabase(DATABASE);
    console.log(`Created database ${DATABASE}`);
  } catch (err) {
    const msg = String(err?.message ?? err);
    if (!/already exists/i.test(msg)) throw err;
    console.log(`Database ${DATABASE} already exists`);
  }

  fs.writeFileSync(
    metaFile,
    JSON.stringify(
      {
        port: PORT,
        user: USER,
        database: DATABASE,
        databaseUrl: connectionUrl,
        startedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );

  console.log("");
  console.log("PostgreSQL 16 ready (embedded, isolated)");
  console.log(`  DATABASE_URL=${connectionUrl}`);
  console.log("  Stop with Ctrl+C or: pnpm db:down");
  console.log("");

  const shutdown = async () => {
    console.log("\nStopping PostgreSQL …");
    try {
      await pg.stop();
    } catch (e) {
      console.error(e);
    }
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  await new Promise(() => {});
}

async function stop() {
  const pg = createPg();
  try {
    await pg.stop();
    console.log("Stopped embedded PostgreSQL");
  } catch (err) {
    console.error("Stop failed (may already be stopped):", err?.message ?? err);
  }
}

async function status() {
  if (fs.existsSync(metaFile)) console.log(fs.readFileSync(metaFile, "utf8"));
  console.log(`Expected URL: ${connectionUrl}`);
  console.log(`Cluster initialized: ${alreadyInitialized()}`);
}

const cmd = process.argv[2] ?? "start";
if (cmd === "start") await start();
else if (cmd === "stop") await stop();
else if (cmd === "status") await status();
else if (cmd === "url") console.log(connectionUrl);
else {
  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}
