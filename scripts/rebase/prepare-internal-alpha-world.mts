import { MongoClient } from "mongodb";

const DEFAULT_DATABASE = "lorsain-2-dev-terena-processing-internal-alpha-20261220-s21";
const databaseArg = process.argv.find((arg) => arg.startsWith("--database="));
const database = databaseArg ? databaseArg.slice("--database=".length) : DEFAULT_DATABASE;

if (!/^lorsain-2-dev-terena-processing-internal-alpha-[a-z0-9-]+$/.test(database))
  throw new Error(
    "The playable target must match lorsain-2-dev-terena-processing-internal-alpha-[a-z0-9-]+"
  );

process.env.MONGODB_URI = `mongodb://127.0.0.1:27018/${database}?replicaSet=rs0`;
process.env.MONGODB_DB = database;
process.env.MONGO_DB_NAME = database;
process.env.DISABLE_DEV_BACKGROUND = "1";
process.env.CRON_OWNER = "none";

const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });

try {
  await client.connect();
  const hello = await client.db("admin").command({ hello: 1 });
  if (hello.setName !== "rs0" || hello.isWritablePrimary !== true)
    throw new Error("Preparation requires the local writable rs0 replica set");
  const db = client.db(database);
  const existing = await db.listCollections().toArray();
  if (existing.length > 0)
    throw new Error(
      "Refusing to reset or overwrite an existing world. Preparation only initializes an empty target."
    );

  const { bootstrapGameWorld } = await import("../../src/lib/admin/bootstrapGameWorld");
  await bootstrapGameWorld({
    db,
    preset: "2028-default",
    qualification: "isolated-development",
    developmentTarget: { databaseName: database },
    log: (message: string) => {
      if (!message.includes("✓")) console.log(message);
    },
  });

  const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
  await gameStateCollection(db).updateOne(
    { _id: "current", currentTurn: 1, isActive: false },
    {
      $set: {
        nppAutonomyLevel: "off",
        nppAutonomyEnabled: false,
        nppTurnoverEnabled: false,
        nppPartyRenewalEnabled: false,
        nppCorpStrategyEnabled: false,
        nppForeignPolicyMode: "off",
        appropriationsEnabled: true,
        appropriationsStartTurn: 1,
      },
    }
  );
  await db.collection("gameConfig").updateOne({ _id: "default" } as never, {
    $set: {
      simSandbox: true,
      producerMarketLiveFromTurn: 1,
      nppEconomyEnabled: false,
      producerDemandScaleRampStage: 2,
      producerDemandScaleRampConserveM2: true,
      privateBankingEnabled: false,
    },
  });
  await db
    .collection("systemSettings")
    .updateOne(
      { _id: "healthConfig" } as never,
      { $set: { integrityCheckCadenceTurns: 1 } },
      { upsert: true }
    );

  const { enterCountryForPlayers } = await import("../../src/lib/world/playerHandoff");
  await enterCountryForPlayers(db, "TER");

  const { terenaInternalAlphaProcessingRefusal } =
    await import("../../src/lib/countries/ter/processingQualification");
  const state = await gameStateCollection(db).findOne({ _id: "current" });
  const refusal = await terenaInternalAlphaProcessingRefusal(db, state, {
    databaseName: database,
    expectedTurn: 1,
  });
  if (refusal) throw new Error("Prepared target is not qualified: " + refusal);
  const country = await db
    .collection("countryGameStates")
    .findOne({ _id: "TER" } as never, { projection: { status: 1, enabledForPlayers: 1 } });
  if (country?.status !== "active" || country?.enabledForPlayers !== true)
    throw new Error("Terena player admission did not open on the prepared target");
  console.log(
    `Prepared qualified Internal Alpha target ${database}: 2028-default, turn 1, Terena admission active and turn processing qualified.`
  );
} finally {
  await client.close();
}
