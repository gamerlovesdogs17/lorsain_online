import assert from "node:assert/strict";
import { MongoClient } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

/**
 * Enables the Living World simulation profile on a NEW isolated clone:
 * native NPP turnover and party renewal on, autonomy and private banking off.
 * Refuses preserved worlds and non-living targets.
 */
const LIVING = /^lorsain-2-dev-terena-processing-living-world-[a-z0-9-]+$/;
const PROTECTED = new Set([
  "lorsain-2-dev-terena-processing-internal-alpha-20261220-s21",
  "lorsain-2-dev-terena-processing-internal-alpha-s53b-20261221",
  "lorsain-2-dev-terena-processing-internal-alpha-s55-20261222",
  "lorsain-2-dev-terena-processing-internal-alpha-s55d-20261222",
]);

async function main() {
  const args = process.argv.slice(2);
  const database = args.find((value) => value.startsWith("--database="))?.split("=")[1];
  assert.match(
    database ?? "",
    LIVING,
    "Supply --database=lorsain-2-dev-terena-processing-living-world-<id>"
  );
  assert.ok(!PROTECTED.has(database!), "Refusing a preserved world");

  const client = new MongoClient(localMongoTarget(database!), { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    assertLocalReplicaPrimary(await client.db("admin").command({ hello: 1 }));
    const db = client.db(database!);
    const state = await db.collection("gameState").findOne({ _id: "current" as never });
    assert.ok(state, "No game state");
    assert.equal(state.preset, "2028-default");
    const config = await db.collection("gameConfig").findOne({ _id: "default" as never });
    assert.ok(config, "No game config");

    await db.collection("gameState").updateOne(
      { _id: "current" as never },
      {
        $set: {
          nppTurnoverEnabled: true,
          nppPartyRenewalEnabled: true,
          nppAutonomyLevel: "off",
          nppAutonomyEnabled: false,
          terenaPoliticalAutonomyEnabled: true,
          nppCorpStrategyEnabled: false,
          appropriationsEnabled: true,
          appropriationsStartTurn: 1,
          updatedAt: new Date(),
        },
      }
    );
    await db.collection("gameConfig").updateOne(
      { _id: "default" as never },
      {
        $set: {
          nppEconomyEnabled: false,
          privateBankingEnabled: false,
          producerDemandScaleRampStage: 2,
          producerDemandScaleRampConserveM2: true,
        },
      }
    );
    const after = await db.collection("gameState").findOne(
      { _id: "current" as never },
      {
        projection: {
          currentTurn: 1,
          nppTurnoverEnabled: 1,
          nppPartyRenewalEnabled: 1,
          nppAutonomyLevel: 1,
          nppAutonomyEnabled: 1,
          terenaPoliticalAutonomyEnabled: 1,
          nppCorpStrategyEnabled: 1,
          appropriationsEnabled: 1,
          appropriationsStartTurn: 1,
        },
      }
    );
    console.log(JSON.stringify({ status: "prepared", database, state: after }));
  } finally {
    await client.close();
  }
}

await main();
process.exit(0);
