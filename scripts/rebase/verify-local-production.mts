import assert from "node:assert/strict";
import { MongoClient } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

async function main() {
  const [dbArg, companyArg, turnArg, ...extra] = process.argv.slice(2);
  const database = dbArg?.replace(/^--database=/, "");
  const sequentialId = Number(companyArg?.replace(/^--corporation=/, ""));
  const expectedTurn = Number(turnArg?.replace(/^--expect-turn=/, ""));
  if (
    extra.length ||
    !dbArg?.startsWith("--database=") ||
    !database ||
    !/^lorsain-2-vacant-[a-z0-9-]+$/.test(database) ||
    !companyArg?.startsWith("--corporation=") ||
    !turnArg?.startsWith("--expect-turn=") ||
    !Number.isSafeInteger(sequentialId) ||
    sequentialId < 1 ||
    !Number.isSafeInteger(expectedTurn) ||
    expectedTurn < 1
  )
    throw new Error(
      "Supply isolated --database=lorsain-2-vacant-<id> --corporation=<id> --expect-turn=<turn>"
    );
  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db();
    assertLocalReplicaPrimary(await db.admin().command({ hello: 1 }));
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { corporationsCollection } = await import("../../src/lib/db/repositories/corporations");
    const { corporateSectorsCollection } =
      await import("../../src/lib/db/repositories/corporateSectors");
    const { collectSeatIntegrity } = await import("../../src/lib/turn/gameHealthSnapshot");
    const world = await gameStateCollection(db).findOne({ _id: "current" });
    assert.ok(world);
    assert.equal(world?.preset, "2027-default");
    assert.equal(world.currentTurn, expectedTurn);
    assert.equal(world.isActive, false);
    assert.notEqual(world.isProcessing, true);
    const company = await corporationsCollection(db).findOne({ sequentialId });
    assert.ok(company);
    const sectors = await corporateSectorsCollection(db)
      .find({ corporationId: company._id })
      .toArray();
    assert.ok(sectors.length > 0);
    const result = sectors.map((sector) => {
      assert.equal(sector.buildQueue?.length ?? 0, 0);
      assert.ok((sector.plantCount ?? 0) > 0);
      const pnl = sector.plantsPnl;
      assert.ok(pnl && pnl.turn === expectedTurn);
      assert.ok(pnl.revenue > 0 && pnl.profit > 0);
      assert.ok(Math.abs(pnl.revenue - pnl.totalCost - pnl.profit) < 1e-6);
      return {
        sectorType: sector.sectorType,
        plants: sector.plantCount,
        workers: sector.workers,
        nativePnl: {
          revenue: pnl.revenue,
          totalCost: pnl.totalCost,
          profit: pnl.profit,
          turn: pnl.turn,
        },
      };
    });
    const seats = await collectSeatIntegrity(db);
    assert.equal(seats.orphanedOfficialCount, 0);
    console.log(
      JSON.stringify({
        database,
        turn: expectedTurn,
        paused: true,
        sectors: result,
        seats,
        readOnly: true,
      })
    );
  } finally {
    await client.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
