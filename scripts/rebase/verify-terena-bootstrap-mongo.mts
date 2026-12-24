import { randomBytes } from "node:crypto";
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
    !/^lorsain-2-dev-terena-[a-z0-9-]+$/.test(database)
  )
    throw new Error("Supply a fresh --database=lorsain-2-dev-terena-<id>");
  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.NEXT_PUBLIC_BASE_URL = "http://127.0.0.1:3010";
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    process.env[key] = randomBytes(32).toString("hex");
  for (const key of [
    "CLOUDFLARE_R2_ACCOUNT_ID",
    "CLOUDFLARE_R2_ACCESS_KEY_ID",
    "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
    "CLOUDFLARE_R2_BUCKET_NAME",
  ])
    delete process.env[key];
  const deniedExternalRequests: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (resource, init) => {
    const url = new URL(
      typeof resource === "string"
        ? resource
        : resource instanceof URL
          ? resource.href
          : resource.url
    );
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
      deniedExternalRequests.push(url.origin);
      throw new Error("External requests are disabled in this isolated fixture");
    }
    return originalFetch(resource, init);
  };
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
    const { bootstrapGameWorld } = await import("../../src/lib/admin/bootstrapGameWorld");
    const { checkSeedContract } = await import("../../src/lib/seeds/contract/checkSeedContract");
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { nppsCollection } = await import("../../src/lib/db/repositories/npps");
    const { macroMetricsCollection } = await import("../../src/lib/db/repositories/macroMetrics");
    const { seedTerenaInfrastructure } =
      await import("../../src/lib/countries/ter/seedInfrastructure");
    const { developmentWorldQualification } =
      await import("../../src/lib/world/rules/developmentQualification");
    const { processTurn } = await import("../../src/lib/turnSystem");
    const { assertCanOpenCountryToPlayers } =
      await import("../../src/lib/world/countryReadinessContract");
    assert(checkSeedContract("2028-default").length > 0, "Shipping qualification stays closed");
    assert.deepEqual(checkSeedContract("2028-default", "isolated-development"), []);
    const options = {
      db,
      preset: "2028-default",
      qualification: "isolated-development" as const,
      developmentTarget: { databaseName: database },
      log: console.log,
    };
    await assert.rejects(
      bootstrapGameWorld({ ...options, developmentTarget: { databaseName: "wrong" } }),
      /exact isolated target/
    );
    await assert.rejects(
      bootstrapGameWorld({
        ...options,
        log: (message) => {
          if (message.startsWith("TER native companies inserted:"))
            throw new Error("deliberate native bootstrap country rollback");
        },
      }),
      /deliberate native bootstrap country rollback/
    );
    for (const name of [
      "npps",
      "corporations",
      "bonds",
      "electedOfficials",
      "cabinetMembers",
      "exchangeRates",
      "federalBudget",
    ])
      assert.equal(await db.collection(name).countDocuments(), 0, name + " must roll back");
    assert.equal((await gameStateCollection(db).findOne({ _id: "current" }))?.currentTurn, 0);
    const summary = await bootstrapGameWorld(options);
    assert(summary);
    assert.equal(summary.states, 21);
    assert.equal(summary.seats, 49);
    assert.equal(summary.electedOfficials, 431);
    const { loadCountryTiers } = await import("../../src/lib/country/countryTier");
    const tiers = await loadCountryTiers(db);
    assert.deepEqual(tiers.registeredIds, ["TER"]);
    assert.deepEqual(tiers.fullSimulationIds, ["TER"]);
    assert.deepEqual(tiers.backgroundIds, []);
    assert.equal(tiers.tierOf("US"), "absent");
    const state = await gameStateCollection(db).findOne({ _id: "current" });
    assert.equal(state?.currentTurn, 1);
    assert.equal(state?.currentYear, 2028);
    assert.equal(state?.startingYear, 2028);
    assert.equal(state?.isActive, false);
    assert.equal(state?.nextScheduledTurn, null);
    assert.equal(state?.developmentInitialization?.version, 1);
    assert.equal(state?.forexEnabled, false);
    assert.equal(
      (await db.collection("gameConfig").findOne({ _id: "default" } as Record<string, unknown>))
        ?.privateBankingEnabled,
      false
    );
    const regions = await db.collection("states").find({ countryId: "TER" }).toArray();
    assert.equal(
      regions.reduce((sum, row) => sum + row.population, 0),
      72_000_000
    );
    assert.equal(await db.collection("states").countDocuments({ countryId: { $ne: "TER" } }), 0);
    assert.equal(await db.collection("npps").countDocuments(), 539);
    assert.equal(await db.collection("corporations").countDocuments(), 9);
    assert.equal(await db.collection("cabinetMembers").countDocuments(), 12);
    assert.equal(
      await db.collection("electedOfficials").countDocuments({ officeType: "terAssembly" }),
      420
    );
    assert.equal(
      await db.collection("electedOfficials").countDocuments({
        officeType: "constitutional_court_justice",
      }),
      9
    );
    assert.equal(
      await db.collection("terenaAssemblyLeadershipTerms").countDocuments({ endedTurn: null }),
      3
    );
    assert.equal(
      await db.collection("terenaAssemblyLeadershipElections").countDocuments({
        status: { $in: ["nominating", "voting"] },
      }),
      9
    );
    const committeeDocs = await db.collection("terenaAssemblyCommittees").find({}).toArray();
    assert.equal(committeeDocs.length, 6);
    assert(
      committeeDocs.every((committee) => committee.members?.length === 15),
      "All six opening Assembly committees must have fifteen members"
    );
    assert.equal(await db.collection("bonds").countDocuments(), 64);
    const budget = await db.collection("federalBudget").findOne({ countryId: "TER" });
    assert.equal(budget?.treasuryCashLocal, 50_000_000_000);
    const monetary = await db
      .collection("moneySupplySnapshots")
      .findOne({ _id: "0:TRN" } as Record<string, unknown>);
    assert(monetary);
    const moneyRows = {
      externalBroadMoneyTrn: monetary.externalBroadMoney,
      governmentLiquidTrn: monetary.governmentLiquid,
      corporateLiquidTrn: monetary.corporateLiquid,
      partyLiquidTrn: monetary.partyLiquid,
    };
    assert.equal(
      monetary.m2,
      Object.values(moneyRows).reduce((sum, amount) => sum + amount, 0)
    );
    assert.equal(monetary.bankVaultCash, 10_000_000);
    assert.equal(monetary.corporateLiquid + monetary.bankVaultCash, 2_280_000_000);
    const national = await macroMetricsCollection(db).findOne({ _id: "ter_national" });
    assert.equal(national?.economic?.laborForce?.value, 34_379_828);
    assert.equal(national?.economic?.unemploymentRate?.value, 7.75);
    const regional = await macroMetricsCollection(db)
      .find({ countryId: "TER", _id: { $ne: "ter_national" } })
      .toArray();
    assert.equal(
      Math.round(
        regional.reduce(
          (sum, row) =>
            sum +
            row.labourEmployment!.backgroundEmployed +
            row.labourEmployment!.corporateEmployed,
          0
        )
      ),
      31_715_374
    );
    assert.equal(await db.collection("countryState").countDocuments(), 1);
    assert.equal(
      await db.collection("countryGameStates").countDocuments({ absentInEra: false }),
      1
    );
    const presence = await db.collection("countryGameStates").findOne({ _id: "TER" as never });
    assert.equal(presence?.enabledForPlayers, false);
    assert.equal(presence?.economyPreview, false);
    assert.equal(presence?.status, "coming-soon");
    assert.equal(await db.collection("stateResourceCapacity").countDocuments(), 21);
    const energy = await db.collection("energyPlants").find({}).toArray();
    const transport = await db.collection("infraProjects").find({}).toArray();
    assert(energy.length > 0 && transport.length > 0);
    assert(
      energy.every((row) => row.countryId === "TER" && row.positionId === "minister_of_energy")
    );
    assert(transport.every((row) => row.countryId === "TER" && row.status === "operational"));
    assert((await db.collection("legislationTypes").countDocuments()) > 0);
    assert((await db.collection("achievements").countDocuments()) > 0);
    assert((await db.collection("corporations").listIndexes().toArray()).length > 1);
    const person = await nppsCollection(db).findOne({ countryId: "TER" });
    assert(person);
    await nppsCollection(db).updateOne({ _id: person._id }, { $set: { politicalInfluence: 91 } });
    await seedTerenaInfrastructure(db, new Date("2028-01-01T00:00:00Z"));
    assert.deepEqual(await bootstrapGameWorld(options), summary);
    assert.equal((await nppsCollection(db).findOne({ _id: person._id }))?.politicalInfluence, 91);
    assert.equal(await db.collection("corporations").countDocuments(), 9);
    assert.equal(await db.collection("bonds").countDocuments(), 64);
    assert.equal(
      (await db.collection("federalBudget").findOne({ countryId: "TER" }))?.treasuryCashLocal,
      50_000_000_000
    );
    assert.throws(() => assertCanOpenCountryToPlayers("TER", "2028-default"));
    const phases: string[] = [];
    const turn = await processTurn({
      onPhaseCompleted: async (phase) => {
        phases.push(phase.name);
      },
    });
    assert.equal(turn.success, false);
    assert.match(turn.message, /development processing is not qualified/);
    assert.deepEqual(phases, []);
    assert.equal((await gameStateCollection(db).findOne({ _id: "current" }))?.currentTurn, 1);
    assert.deepEqual(deniedExternalRequests, []);
    console.log(
      JSON.stringify({
        database,
        entryPoint: "bootstrapGameWorld",
        qualification: developmentWorldQualification("2028-default"),
        summary,
        population: 72_000_000,
        employed: 31_715_374,
        laborForce: 34_379_828,
        nationalUnemploymentPercent: 7.75,
        npcs: 539,
        cabinet: 12,
        companies: 9,
        registeredCountries: tiers.registeredIds,
        fullSimulationCountries: tiers.fullSimulationIds,
        sovereignInstruments: 64,
        treasuryTrn: 50_000_000_000,
        measuredM2Trn: monetary.m2,
        moneyRows,
        excludedBankVaultTrn: monetary.bankVaultCash,
        resources: 21,
        energyPlants: energy.length,
        operationalTransportAssets: transport.length,
        nativeIndexes: "created",
        countryTransactionRollback: "passed; shared catalogs retained",
        changedStateReplay: "passed",
        initialClock: { turn: 1, year: 2028, paused: true },
        completeTurns: 0,
        turnRefusal: turn.message,
        playerAdmission: "closed",
        externalRequests: deniedExternalRequests,
      })
    );
  } finally {
    await client.close();
    const pending = global._mongoClientPromise;
    global._mongoClientPromise = undefined;
    await (await pending?.catch(() => null))?.close();
    globalThis.fetch = originalFetch;
  }
}
// Native host imports can retain timers after the isolated database clients close.
main().then(
  () => process.stdout.write("", () => process.exit(0)),
  (error) =>
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`, () =>
      process.exit(1)
    )
);
