import assert from "node:assert/strict";
import dotenv from "dotenv";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

async function main() {
  const [databaseArg, action, ...extra] = process.argv.slice(2);
  const database = databaseArg?.replace(/^--database=/, "");
  if (
    !databaseArg?.startsWith("--database=") ||
    !database ||
    !/^lorsain-2-(vacant|test)-[a-z0-9-]+$/.test(database) ||
    !["start", "stop", "turn", "advance"].includes(action) ||
    (action !== "advance" && extra.length)
  )
    throw new Error("Supply --database=lorsain-2-vacant-<id> start|stop|turn|advance");
  const count = action === "advance" ? Number(extra[0]?.replace(/^--turns=/, "")) : 1;
  const expectedTurn =
    action === "advance" ? Number(extra[1]?.replace(/^--expect-turn=/, "")) : null;
  if (
    action === "advance" &&
    (extra.length !== 2 ||
      !extra[0]?.startsWith("--turns=") ||
      !extra[1]?.startsWith("--expect-turn=") ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 12 ||
      !Number.isInteger(expectedTurn) ||
      expectedTurn! < 0)
  )
    throw new Error("Advance requires --turns=1..12 --expect-turn=<current>");

  dotenv.config({ path: ".env.local", quiet: true });
  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";

  try {
    const { getDb } = await import("../../src/lib/mongodb");
    const db = await getDb();
    assertLocalReplicaPrimary(await db.admin().command({ hello: 1 }));
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const world = await gameStateCollection(db).findOne({ _id: "current" });
    assert.ok(world, "Bootstrap the isolated world first");
    assert.equal(world?.preset, "2027-default", "Only the supported fallback is admitted");
    assert.notEqual(world.isProcessing, true, "An existing turn must finish first");
    const { startTurnSystem, stopTurnSystem, processTurn } =
      await import("../../src/lib/turnSystem");
    if (action === "turn" || action === "advance") {
      if (action === "advance") {
        assert.equal(world.currentTurn, expectedTurn, "Unexpected world turn; no turns requested");
        assert.equal(world.isActive, false, "Bounded advancement requires a paused world");
        assert.equal((await startTurnSystem()).success, true);
      } else assert.equal(world.isActive, true, "Resume through start before requesting one turn");
      try {
        for (let step = 1; step <= count; step++) {
          const result = await processTurn();
          console.log(JSON.stringify({ database, ...result }));
          assert.equal(result.success, true, result.message);
          assert.equal(result.turn, world.currentTurn + step, "The native turn must advance once");
          assert.equal(result.warnings.length, 0, "Review native phase warnings before acceptance");
          const { drainDeferredTurnWork } = await import("../../src/lib/turn/deferredTurnWork");
          await drainDeferredTurnWork();
          const scanDeadline = Date.now() + 60_000;
          while (globalThis._ahdPostTurnScansRunning && Date.now() < scanDeadline)
            await new Promise((resolve) => setTimeout(resolve, 100));
          assert.notEqual(
            globalThis._ahdPostTurnScansRunning,
            true,
            "Post-turn scans did not finish"
          );
          assert.notEqual(
            result.health?.qualification,
            "non-passing",
            "Native integrity checks require review before further turns"
          );
        }
      } finally {
        assert.equal((await stopTurnSystem()).success, true);
        const { drainDeferredTurnWork } = await import("../../src/lib/turn/deferredTurnWork");
        await drainDeferredTurnWork();
        const scanDeadline = Date.now() + 60_000;
        while (globalThis._ahdPostTurnScansRunning && Date.now() < scanDeadline)
          await new Promise((resolve) => setTimeout(resolve, 100));
        assert.notEqual(
          globalThis._ahdPostTurnScansRunning,
          true,
          "Post-turn scans did not finish"
        );
      }
    } else {
      const result = await (action === "start" ? startTurnSystem() : stopTurnSystem());
      assert.equal(result.success, true, result.message);
      console.log(JSON.stringify({ database, action, ...result }));
    }
  } finally {
    const pendingClient = global._mongoClientPromise;
    global._mongoClientPromise = undefined;
    const client = await pendingClient?.catch(() => null);
    await client?.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Local world control failed");
  process.exitCode = 1;
});
