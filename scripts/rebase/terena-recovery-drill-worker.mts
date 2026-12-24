/**
 * Rehearsal worker for persistent-world recovery drills. Runs the ordinary
 * native turn host against one disposable recovery database. An explicit
 * in-process drill spec can terminate this process at a named boundary.
 */
import { randomBytes } from "node:crypto";
import { MongoClient } from "mongodb";

const args = new Map(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith("--"))
    .map((arg) => {
      const [key, ...value] = arg.replace(/^--/, "").split("=");
      return [key, value.join("=") || "true"];
    })
);
const database = args.get("database") ?? "";
const maxTurns = Number(args.get("max-turns") ?? 1);
const stopAfter = args.has("stop-after") ? Number(args.get("stop-after")) : null;
const pauseMs = Number(args.get("pause-ms") ?? 0);

if (!/^lorsain-2-dev-terena-processing-living-world-recovery-[a-z0-9-]+$/.test(database)) {
  throw new Error(
    `Refusing recovery drill database outside the recovery name pattern: ${database}`
  );
}

const base = process.env.LIVING_WORLD_MONGO_BASE ?? "mongodb://127.0.0.1:27018";
process.env.MONGODB_URI = `${base}/${database}?replicaSet=rs0`;
process.env.MONGODB_DB = database;
process.env.MONGO_DB_NAME = database;
process.env.DISABLE_DEV_BACKGROUND = "1";
process.env.CRON_OWNER = "none";
process.env.AHD_TURN_RESILIENCE_STAGE = process.env.AHD_TURN_RESILIENCE_STAGE ?? "2";
for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET", "INTERNAL_API_KEY"])
  process.env[key] = randomBytes(32).toString("hex");

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 6000 });
let stopSystem: (() => Promise<unknown>) | undefined;

try {
  await client.connect();
  const rawDb = client.db(database);
  const initial = await rawDb.collection("gameState").findOne({ _id: "current" as never });
  if (!initial) throw new Error("Recovery drill database has no game state");

  const { armRecoveryDrill, parseRecoveryDrillSpec } =
    await import("../../src/lib/turn/faultInjection");
  armRecoveryDrill(parseRecoveryDrillSpec(process.env.AHD_RECOVERY_DRILL_KILL));

  const { getDb } = await import("../../src/lib/mongodb");
  const db = await getDb();
  const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
  const { startTurnSystem, stopTurnSystem, processTurn } = await import("../../src/lib/turnSystem");
  const { drainDeferredTurnWork } = await import("../../src/lib/turn/deferredTurnWork");
  const {
    installTurnWorkerStopHandlers,
    isTurnLoopStopRequested,
    turnLoopStopReason,
    requestTurnLoopStop,
  } = await import("../../src/lib/turn/turnLoopStop");
  installTurnWorkerStopHandlers();
  const started = await startTurnSystem();
  if (!started.success) throw new Error(`Turn system did not start: ${started.message}`);
  stopSystem = stopTurnSystem;

  let processed = 0;
  let lastResult: Record<string, unknown> | null = null;
  while (processed < maxTurns) {
    if (isTurnLoopStopRequested()) break;
    const state = await gameStateCollection(db).findOne({ _id: "current" });
    if (!state) throw new Error("Game state disappeared");
    if (!state.isActive) throw new Error("Recovery drill world is not active");
    const result = await processTurn();
    await drainDeferredTurnWork();
    const deadline = Date.now() + 60_000;
    while ((globalThis as { _ahdPostTurnScansRunning?: boolean })._ahdPostTurnScansRunning) {
      if (Date.now() >= deadline) throw new Error("Post-turn scans did not finish");
      await sleep(100);
    }
    processed += 1;
    lastResult = {
      turn: result.turn,
      success: result.success,
      message: result.message,
      warnings: result.warnings ?? [],
      health: result.health,
    };
    process.stdout.write(`DRILL_TURN ${JSON.stringify(lastResult)}\n`);
    if (stopAfter !== null && processed >= stopAfter) {
      requestTurnLoopStop("drill-stop-after");
    }
    if (processed < maxTurns && pauseMs > 0 && !isTurnLoopStopRequested()) await sleep(pauseMs);
    if (!result.success) break;
  }
  const finalState = await gameStateCollection(db).findOne({ _id: "current" });
  process.stdout.write(
    `DRILL_DONE ${JSON.stringify({
      processed,
      stopped: isTurnLoopStopRequested(),
      stopReason: turnLoopStopReason(),
      currentTurn: finalState?.currentTurn ?? null,
      isActive: finalState?.isActive ?? null,
      isProcessing: finalState?.isProcessing ?? false,
      processingPhase: finalState?.processingPhase ?? null,
      processingTargetTurn: finalState?.processingTargetTurn ?? null,
      lastResult,
    })}\n`
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  if (stopSystem) await stopSystem().catch(() => {});
  await client.close().catch(() => {});
}
// Long-lived turn-system timers must not keep this bounded rehearsal process alive.
process.exit(process.exitCode ?? 0);
