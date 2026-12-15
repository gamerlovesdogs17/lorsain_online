import assert from "node:assert/strict";
import { MongoClient, type Document } from "mongodb";

async function main() {
  const args = process.argv.slice(2);
  const database = args[0]?.replace(/^--database=/, "");
  if (
    args.length !== 1 ||
    !args[0].startsWith("--database=") ||
    !database ||
    !/^lorsain-2-test-terena-[a-z0-9-]+$/.test(database)
  )
    throw new Error(
      "Supply --database=lorsain-2-test-terena-<fresh-id>; existing data is never reset"
    );
  const uri = `mongodb://127.0.0.1:27018/${database}?replicaSet=rs0`;
  process.env.MONGODB_URI = uri;
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db();
    const hello = await db.admin().command({ hello: 1 });
    assert.equal(hello.setName, "rs0");
    assert.equal(hello.isWritablePrimary, true);
    assert.equal(
      (await db.listCollections({}, { nameOnly: true }).toArray()).length,
      0,
      "Refusing to modify a nonempty database"
    );
    const { assertSeedContract } = await import("../../src/lib/seeds/contract/checkSeedContract");
    assert.throws(() => assertSeedContract("2028-default"), /not a shipping preset/);
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { seedTER } = await import("../../src/lib/admin/seed/seedTER");
    const { seedTERCanonicalPopulation } =
      await import("../../src/lib/countries/ter/seedCanonicalPopulation");
    const { statesCollection } = await import("../../src/lib/db/repositories/states");
    const { macroMetricsCollection } = await import("../../src/lib/db/repositories/macroMetrics");
    const { politicalPartiesCollection } =
      await import("../../src/lib/db/repositories/politicalParties");
    const { federalBudgetCollection } = await import("../../src/lib/db/repositories/federalBudget");
    const { centralBanksCollection } = await import("../../src/lib/db/repositories/centralBanks");
    const { exchangeRatesCollection } = await import("../../src/lib/db/repositories/exchangeRates");
    const { regionDemographicsCollection } =
      await import("../../src/lib/db/repositories/regionDemographics");
    const { nppsCollection } = await import("../../src/lib/db/repositories/npps");
    const { electedOfficialsCollection } =
      await import("../../src/lib/db/repositories/electedOfficials");
    const { cabinetMembersCollection } =
      await import("../../src/lib/db/repositories/cabinetMembers");
    // This inactive fixture header admits a subset seed test, never a playable world.
    await gameStateCollection<Document & { _id: string }>(db).insertOne({
      _id: "current",
      preset: "2028-default",
      currentTurn: 0,
      currentYear: 2028,
      startingYear: 2028,
      isActive: false,
      isProcessing: false,
      forexEnabled: false,
    });
    const now = new Date("2028-01-01T00:00:00Z");
    await gameStateCollection(db).updateOne({ _id: "current" }, { $set: { isActive: true } });
    await assert.rejects(
      seedTER(db, false, () => {}, "2028-default"),
      /empty opening/
    );
    assert.equal(await statesCollection(db).countDocuments(), 0);
    await gameStateCollection(db).updateOne({ _id: "current" }, { $set: { isActive: false } });
    await seedTER(db, false, () => {}, "2028-default");
    await seedTERCanonicalPopulation(db, {
      now,
      makePersonality: () => ({ loyalty: 50, ambition: 50, stubbornness: 40 }),
    });
    const regions = await statesCollection(db).find({ countryId: "TER" }).toArray();
    const macro = await macroMetricsCollection(db).find({ countryId: "TER" }).toArray();
    assert.equal(regions.length, 21);
    assert.equal(macro.length, 21);
    assert.equal(
      regions.reduce((s, r) => s + r.population, 0),
      72_000_000
    );
    assert.equal(
      regions.reduce((s, r) => s + (r.workingAgePopulation ?? 0), 0),
      46_459_241
    );
    assert.ok(Math.abs(regions.reduce((s, r) => s + r.gdp, 0) - 3_240_000) < 1e-6);
    assert.equal(
      macro.reduce((s, r) => s + (r.labourEmployment?.laborForce ?? 0), 0),
      34_379_828
    );
    assert.ok(
      Math.abs(
        macro.reduce((s, r) => s + (r.labourEmployment?.backgroundEmployed ?? 0), 0) - 31_715_374
      ) < 1e-6
    );
    const budget = await federalBudgetCollection(db).findOne({ _id: "TER" });
    assert.equal(budget?.revenue.total, 1_101_600_000_000);
    assert.equal(budget?.spending.total, 1_198_800_000_000);
    assert.equal(budget?.spending.debtInterest, 84_240_000_000);
    assert.equal(budget?.surplus, -97_200_000_000);
    assert.equal(
      (await exchangeRatesCollection<Document & { _id: string }>(db).findOne({ _id: "TER" }))?.rate,
      2
    );
    assert.equal(
      (await centralBanksCollection<Document & { _id: string }>(db).findOne({ _id: "TER" }))
        ?.primeRate,
      4.5
    );
    const parties = politicalPartiesCollection(db);
    const labour = await parties.findOne({ countryId: "TER", abbreviation: "LAB" });
    assert.ok(labour);
    await parties.updateOne({ _id: labour._id }, { $set: { treasury: 4321000 } });
    await federalBudgetCollection(db).updateOne(
      { _id: "TER" },
      { $set: { treasuryCashLocal: 123 } }
    );
    await macroMetricsCollection(db).updateOne(
      { _id: "FDV" },
      { $set: { "labourEmployment.backgroundEmployed": 123 } }
    );
    await seedTER(db, false, () => {}, "2028-default");
    await seedTERCanonicalPopulation(db, {
      now,
      makePersonality: () => ({ loyalty: 50, ambition: 50, stubbornness: 40 }),
    });
    assert.equal((await parties.findOne({ _id: labour._id }))?.treasury, 4321000);
    assert.equal(
      (await federalBudgetCollection(db).findOne({ _id: "TER" }))?.treasuryCashLocal,
      123
    );
    assert.equal(
      (await macroMetricsCollection(db).findOne({ _id: "FDV" }))?.labourEmployment
        ?.backgroundEmployed,
      123
    );
    const counts = {
      regions: await statesCollection(db).countDocuments(),
      macro: await macroMetricsCollection(db).countDocuments(),
      cohorts: await regionDemographicsCollection(db).countDocuments(),
      parties: await parties.countDocuments(),
      npps: await nppsCollection(db).countDocuments(),
      officials: await electedOfficialsCollection(db).countDocuments(),
      ministers: await cabinetMembersCollection(db).countDocuments(),
    };
    assert.deepEqual(counts, {
      regions: 21,
      macro: 21,
      cohorts: 21,
      parties: 6,
      npps: 530,
      officials: 421,
      ministers: 12,
    });
    console.log(
      JSON.stringify(
        {
          scope: "Inactive MongoDB seed fixture, not playable world initialization",
          database,
          counts,
          accounting: "passed before replay mutations",
          replay: "passed",
          shipping2028: false,
          fixtureChanges:
            "Party treasury 4321000, government cash 123 and FDV employment 123 are deliberate test mutations, not opening economic inputs",
          cleanup: "Database retained for inspection; no existing database was reset",
        },
        null,
        2
      )
    );
  } finally {
    await client.close();
  }
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Fixture verification failed");
  process.exitCode = 1;
});
