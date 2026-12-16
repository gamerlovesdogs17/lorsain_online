import assert from "node:assert/strict";
import { MongoClient } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

async function main() {
  const [arg, ...extra] = process.argv.slice(2);
  const database = arg?.replace(/^--database=/, "");
  if (
    !arg?.startsWith("--database=") ||
    extra.length ||
    !database ||
    !/^lorsain-2-test-terena-corporate-[a-z0-9-]+$/.test(database)
  )
    throw new Error("Supply a fresh --database=lorsain-2-test-terena-corporate-<id>");
  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db();
    assertLocalReplicaPrimary(await db.admin().command({ hello: 1 }));
    assert.equal(
      (await db.listCollections().toArray()).length,
      0,
      "Existing databases are never reset"
    );
    const { seedTER } = await import("../../src/lib/admin/seed/seedTER");
    const { seedTerenaCorporations } = await import("../../src/lib/countries/ter/seedCorporations");
    const { seedTERCanonicalPopulation } =
      await import("../../src/lib/countries/ter/seedCanonicalPopulation");
    const { terenaOpeningId } = await import("../../src/lib/countries/ter/openingIds");
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { gameConfigCollection } = await import("../../src/lib/db/repositories/gameConfig");
    const { corporationsCollection } = await import("../../src/lib/db/repositories/corporations");
    const { corporateSectorsCollection } =
      await import("../../src/lib/db/repositories/corporateSectors");
    const { nppsCollection } = await import("../../src/lib/db/repositories/npps");
    const { macroMetricsCollection } = await import("../../src/lib/db/repositories/macroMetrics");
    const { ledgerEntriesCollection } = await import("../../src/lib/db/repositories/ledgerEntries");
    const now = new Date("2028-01-01T00:00:00Z");
    // An inactive subset fixture is not a playable or shipping world.
    await gameStateCollection(db).insertOne({
      _id: "current",
      preset: "2028-default",
      currentTurn: 0,
      currentYear: 2028,
      startingYear: 2028,
      isActive: false,
      isProcessing: false,
    } as never);
    await gameConfigCollection(db).insertOne({ _id: "default", ledgerShadow: true } as never);
    await seedTER(db, false, console.log, "2028-default");
    const { statesCollection } = await import("../../src/lib/db/repositories/states");
    await statesCollection(db).updateOne({ _id: "P18" }, { $set: { countryId: "US" } });
    await assert.rejects(seedTerenaCorporations(db, now), /belongs to country/);
    assert.equal(
      await corporationsCollection(db).countDocuments(),
      0,
      "Earlier company writes must roll back"
    );
    assert.equal(await nppsCollection(db).countDocuments(), 0, "Leader writes must roll back");
    assert.equal(
      await ledgerEntriesCollection(db).countDocuments(),
      0,
      "Grant witnesses must roll back"
    );
    await statesCollection(db).updateOne({ _id: "P18" }, { $set: { countryId: "TER" } });
    await seedTER(db, false, console.log, "2028-default", { corporations: true });
    await seedTERCanonicalPopulation(db, { now });
    const companies = await corporationsCollection(db).find({ countryId: "TER" }).toArray();
    const sectors = await corporateSectorsCollection(db).find({ countryId: "TER" }).toArray();
    assert.equal(companies.length, 9);
    assert.equal(sectors.length, 9);
    assert.equal(await nppsCollection(db).countDocuments({ countryId: "TER" }), 539);
    assert.equal(
      companies.reduce(
        (sum, row) => sum + row.liquidCapital + (row.bankCharter?.cashReserves ?? 0),
        0
      ),
      2_280_000_000
    );
    const { prepareTerenaOpeningProducer } =
      await import("../../src/lib/countries/ter/openingProducer");
    const crewEvidence = sectors.map((sector) => {
      const corporation = companies.find((company) => company._id.equals(sector.corporationId))!;
      const native = prepareTerenaOpeningProducer({
        corporation,
        sector,
        worldEpoch: database,
        turn: 1,
      });
      assert.equal(sector.workers, native.headcount.workers);
      assert.ok(Number.isInteger(sector.workers) && sector.workers >= 0);
      return {
        company: corporation.name,
        workers: sector.workers,
        capacity: sector.capitalStock,
        payrollAnchor: native.prepared.plan.labourCost,
      };
    });
    const explicitJobs = sectors.reduce((sum, row) => sum + row.workers, 0);
    assert.ok(
      explicitJobs > 0 && explicitJobs < 12_250,
      "Starter sites must not absorb unsupported enterprise jobs"
    );
    for (const company of companies) {
      assert.equal(company.liquidCurrencyCode, "TRN");
      assert.equal(company.legalStructure, "generic_corp");
      assert.equal(company.shareholders.length, 1);
      assert.ok(company.publicFloat !== undefined);
      assert.equal(company.shareholders[0].shares + company.publicFloat, company.totalShares);
      assert.equal(company.shareholders[0].shares / company.totalShares, 0.51);
      assert.ok(company.ceoId?.equals(company.shareholders[0].nppId!));
      if (company.name === "Shorren Finance") {
        assert.equal(company.bankCharter?.type, "retail");
        assert.equal(company.bankCharter.status, "active");
        assert.equal(company.bankCharter.currency, "TRN");
        assert.equal(company.bankCharter.cashReserves, company.bankCharter.postedCapital);
        assert.equal(company.bankCharter.totalLoans, 0);
        assert.equal(company.bankCharter.npcDeposits ?? 0, 0);
      } else assert.equal(company.bankCharter, undefined);
    }
    assert.ok(
      sectors.every((sector) => (sector.capitalStock ?? 0) > 0 && (sector.plantCount ?? 0) > 0)
    );
    const grants = await ledgerEntriesCollection(db)
      .find({ txType: "corp_starting_grant" })
      .toArray();
    assert.equal(grants.length, 9);
    assert.ok(
      grants.every(
        (row) => row.balanced && row.legs.reduce((sum, leg) => sum + leg.anchorAmount, 0) === 0
      )
    );
    const macro = await macroMetricsCollection(db)
      .find({ countryId: "TER", _id: { $ne: "ter_national" } })
      .toArray();
    assert.equal(
      macro.reduce((sum, row) => sum + row.labourEmployment!.corporateEmployed, 0),
      explicitJobs
    );
    assert.ok(
      Math.abs(
        macro.reduce(
          (sum, row) =>
            sum +
            row.labourEmployment!.corporateEmployed +
            row.labourEmployment!.backgroundEmployed,
          0
        ) - 31_715_374
      ) < 1e-6
    );
    const first = terenaOpeningId("corporation", "TER-CORP-01");
    await corporationsCollection(db).updateOne({ _id: first }, { $inc: { liquidCapital: -123 } });
    const changed = await corporationsCollection(db).findOne({ _id: first });
    await corporateSectorsCollection(db).updateOne(
      { _id: sectors[0]._id },
      { $inc: { workers: 2 } }
    );
    const playedWorkers = (await corporateSectorsCollection(db).findOne({ _id: sectors[0]._id }))!
      .workers;
    assert.deepEqual(await seedTerenaCorporations(db, now), { inserted: 0, preserved: 9 });
    await seedTERCanonicalPopulation(db, { now });
    assert.equal(
      (await corporateSectorsCollection(db).findOne({ _id: sectors[0]._id }))!.workers,
      playedWorkers
    );
    assert.equal(
      (await corporationsCollection(db).findOne({ _id: first }))?.liquidCapital,
      changed!.liquidCapital
    );
    assert.equal(
      await ledgerEntriesCollection(db).countDocuments({ txType: "corp_starting_grant" }),
      9
    );
    assert.equal(await nppsCollection(db).countDocuments({ countryId: "TER" }), 539);
    await gameStateCollection(db).updateOne({ _id: "current" }, { $set: { isActive: true } });
    await assert.rejects(seedTerenaCorporations(db, now), /empty opening/);
    await gameStateCollection(db).updateOne({ _id: "current" }, { $set: { isActive: false } });
    console.log(
      JSON.stringify({
        database,
        companies: 9,
        businessLeaders: 9,
        canonicalPeople: 530,
        openingGrantTrn: 2_280_000_000,
        explicitJobs,
        crewEvidence,
        nationalJobs: 31_715_374,
        nativePlants: true,
        replay: "passed",
        gameplay: "not demonstrated",
        fixtureBalancesMutatedForReplay: true,
      })
    );
  } finally {
    await client.close();
    const pending = global._mongoClientPromise;
    global._mongoClientPromise = undefined;
    await (await pending?.catch(() => null))?.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
