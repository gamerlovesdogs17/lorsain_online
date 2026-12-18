import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";
import { MongoClient } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

async function main() {
  const [arg, ...extra] = process.argv.slice(2);
  const database = arg?.replace(/^--database=/, "");
  const resume = extra.includes("--resume");
  const institutionalLiquidity = extra.includes("--institutional-liquidity");
  const throughTurn = Number(
    extra.find((value) => value.startsWith("--through-turn="))?.split("=")[1] ?? 2
  );
  if (
    !arg?.startsWith("--database=") ||
    extra.some(
      (value) =>
        value !== "--resume" &&
        value !== "--institutional-liquidity" &&
        !value.startsWith("--through-turn=")
    ) ||
    !Number.isSafeInteger(throughTurn) ||
    throughTurn < 2 ||
    throughTurn > 13 ||
    !database ||
    database === "lorsain-2-dev-terena-processing-20261217-a9" ||
    !/^lorsain-2-dev-terena-processing-[a-z0-9-]+$/.test(database)
  )
    throw new Error("Supply a fresh --database=lorsain-2-dev-terena-processing-<id>");
  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.NEXT_PUBLIC_BASE_URL = "http://127.0.0.1:3010";
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  process.env.NEXT_TELEMETRY_DISABLED = "1";
  process.env.AHD_TURN_ROUNDTRIP_PROFILE = "1";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    process.env[key] = randomBytes(32).toString("hex");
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
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) {
      deniedExternalRequests.push(url.origin);
      throw new Error("External requests are disabled in this isolated development verification");
    }
    return originalFetch(resource, init);
  };
  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  const phases: string[] = [];
  const report: Record<string, unknown> = {
    database,
    sourceRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    completeTurnAccepted: false,
    institutionalLiquidityRequested: institutionalLiquidity,
  };
  const acceptedTurns: unknown[] = [];
  report.acceptedTurns = acceptedTurns;
  const reportPath = `.cache/${database}-${resume ? `through-${throughTurn}` : "report"}.json`;
  let pause: (() => Promise<unknown>) | undefined;
  try {
    await client.connect();
    assertLocalReplicaPrimary(await client.db("admin").command({ hello: 1 }));
    const db = client.db();
    if (!resume)
      assert.equal(
        (await db.listCollections().toArray()).length,
        0,
        "Existing worlds are never reset"
      );
    const checkpoint = async (name: string) =>
      client
        .db(name)
        .collection("gameState")
        .findOne({ _id: "current" } as Record<string, unknown>, {
          projection: { currentTurn: 1, isActive: 1, preset: 1, worldEpochId: 1 },
        });
    const originals = await Promise.all([
      checkpoint("lorsain-2-dev-terena-opening-20261216-b1"),
      checkpoint("lorsain-2-vacant-rc-20261214"),
      checkpoint("lorsain-2-dev-terena-processing-20261217-a9"),
    ]);
    assert.equal(originals[0]?.currentTurn, 1);
    assert.equal(originals[1]?.currentTurn, 15);
    assert.equal(originals[2]?.currentTurn, 13);
    assert(originals.every((row) => row?.isActive === false));
    const { bootstrapGameWorld } = await import("../../src/lib/admin/bootstrapGameWorld");
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { gameConfigCollection } = await import("../../src/lib/db/repositories/gameConfig");
    const { terenaOpeningProcessingRefusal } =
      await import("../../src/lib/countries/ter/processingQualification");
    const { getTurnPhaseRegistry } = await import("../../src/simulation/phases/turnPhaseRegistry");
    const { roundTripReport } = await import("../../src/lib/observability/mongoRoundTrips");
    const { terenaCivilDateAtTurn } =
      await import("../../src/lib/countries/ter/rules/presidentialElection");
    const { startTurnSystem, stopTurnSystem, processTurn } =
      await import("../../src/lib/turnSystem");
    const { drainDeferredTurnWork, pendingDeferredTurnWork, deferredTurnWorkOutcome } =
      await import("../../src/lib/turn/deferredTurnWork");
    const { loadCountryTiers } = await import("../../src/lib/country/countryTier");
    if (!resume) {
      await bootstrapGameWorld({
        db,
        preset: "2028-default",
        qualification: "isolated-development",
        developmentTarget: { databaseName: database },
        log: (message) => {
          if (!message.includes("✓")) console.log(message);
        },
      });
      if (institutionalLiquidity) {
        const { seedTerenaInstitutionalLiquidity } =
          await import("../../src/lib/admin/bootstrapGameWorld");
        report.institutionalOpeningAllocation = await seedTerenaInstitutionalLiquidity(
          db,
          database
        );
      }
      assert.match(
        (await terenaOpeningProcessingRefusal(
          db,
          await gameStateCollection(db).findOne({ _id: "current" }),
          { databaseName: database, expectedTurn: 1 }
        )) ?? "",
        /not qualified/
      );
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
      await gameConfigCollection(db).updateOne(
        { _id: "default" },
        {
          $set: {
            simSandbox: true,
            producerMarketLiveFromTurn: 1,
            nppEconomyEnabled: false,
            producerDemandScaleRampStage: 2,
            producerDemandScaleRampConserveM2: true,
          },
        }
      );
      await db
        .collection("systemSettings")
        .updateOne(
          { _id: "healthConfig" } as Record<string, unknown>,
          { $set: { integrityCheckCadenceTurns: 1 } },
          { upsert: true }
        );
    }
    const before = await gameStateCollection(db).findOne({ _id: "current" });
    assert(before);
    assert.equal(before.isActive, false, "Verification begins from a paused checkpoint");
    assert(before.currentTurn < throughTurn, "The requested bound must advance the native host");
    const assertion = { databaseName: database, expectedTurn: before.currentTurn };
    assert.equal(await terenaOpeningProcessingRefusal(db, before, assertion), null);
    const snapshot = async () => ({
      world: await gameStateCollection(db).findOne({ _id: "current" }),
      budget: await db.collection("federalBudget").findOne({ countryId: "TER" }),
      money: await db
        .collection("moneySupplySnapshots")
        .find({}, { sort: { turn: -1 }, limit: 1 })
        .next(),
      sectors: await db
        .collection("corporateSectors")
        .find({}, { projection: { workers: 1, inventory: 1, plantsPnl: 1, lastProcessedTurn: 1 } })
        .toArray(),
      people: await db.collection("npps").countDocuments(),
      companies: await db.collection("corporations").countDocuments(),
      tiers: (await loadCountryTiers(db)).registeredIds,
      foreignRows: Object.fromEntries(
        await Promise.all(
          [
            "states",
            "centralBanks",
            "federalBudget",
            "exchangeRates",
            "regionalBudgets",
            "elections",
            "npps",
            "corporations",
            "corporateSectors",
            "energyPlants",
            "infraProjects",
            "stateResourceCapacity",
            "governmentFormations",
            "parliamentaryGovernments",
          ].map(async (collection) => [
            collection,
            await db.collection(collection).countDocuments({
              countryId: { $exists: true, $nin: ["TER"] },
            }),
          ])
        )
      ),
    });
    const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" });
    const untracked = git("ls-files", "--others", "--exclude-standard")
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);
    report.source = {
      revision: git("rev-parse", "HEAD").trim(),
      diffDigest: createHash("sha256").update(git("diff", "HEAD")).digest("hex"),
      newFiles: Object.fromEntries(
        untracked.map((file) => [
          file,
          createHash("sha256").update(readFileSync(file)).digest("hex"),
        ])
      ),
    };
    const openingSnapshot = await snapshot();
    report.before = openingSnapshot;
    report.nativeAdapters = getTurnPhaseRegistry().map((row) => row.key);
    report.startingCivilDate = terenaCivilDateAtTurn(before.currentTurn, before.startingYear!);
    report.profile =
      "opening native host; existing native opening supply; autonomous lifecycle and private banking closed";
    pause = stopTurnSystem;
    assert.equal((await startTurnSystem()).success, true);
    for (let expectedTurn = before.currentTurn; expectedTurn < throughTurn; expectedTurn++) {
      const deferredBefore = deferredTurnWorkOutcome();
      const started = Date.now();
      const result = await processTurn({
        developmentTarget: { databaseName: database, expectedTurn },
        onPhaseCompleted: async (phase) => {
          phases.push(phase.name);
          console.log(`PHASE ${phase.name}`);
        },
      });
      report.result = result;
      report.durationMs = Date.now() - started;
      await drainDeferredTurnWork();
      const deadline = Date.now() + 60_000;
      while (globalThis._ahdPostTurnScansRunning && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 100));
      report.phases = phases;
      const closingSnapshot = await snapshot();
      report.after = closingSnapshot;
      const after = await gameStateCollection(db).findOne({ _id: "current" });
      assert(after);
      report.endingCivilDate = terenaCivilDateAtTurn(after.currentTurn, after.startingYear!);
      report.pendingDeferredWork = pendingDeferredTurnWork();
      report.deferredOutcome = deferredTurnWorkOutcome();
      report.postTurnScansRunning = globalThis._ahdPostTurnScansRunning === true;
      const logs = await db.collection("turnLogs").find({ turn: after.currentTurn }).toArray();
      report.turnLogs = logs;
      const afterOriginals = await Promise.all([
        checkpoint("lorsain-2-dev-terena-opening-20261216-b1"),
        checkpoint("lorsain-2-vacant-rc-20261214"),
        checkpoint("lorsain-2-dev-terena-processing-20261217-a9"),
      ]);
      assert.deepEqual(afterOriginals, originals, "Comparison checkpoints must remain unchanged");
      assert.equal(result.success, true, result.message);
      assert.equal(result.turn, expectedTurn + 1);
      assert.equal(after.currentTurn, expectedTurn + 1);
      assert.deepEqual((await loadCountryTiers(db)).registeredIds, ["TER"]);
      assert.deepEqual(closingSnapshot.foreignRows, openingSnapshot.foreignRows);
      assert.equal(await db.collection("states").countDocuments({ countryId: { $ne: "TER" } }), 0);
      assert.equal(await db.collection("corporations").countDocuments(), 9);
      assert.equal(await db.collection("npps").countDocuments(), 539);
      assert.equal(
        result.warnings.length,
        0,
        "Native warnings require investigation before acceptance"
      );
      assert(result.health, "Complete native health reporting is required");
      assert.equal(result.health.qualification, "passing");
      assert.equal(pendingDeferredTurnWork(), 0);
      assert.equal(deferredTurnWorkOutcome().failed, deferredBefore.failed);
      assert.notEqual(globalThis._ahdPostTurnScansRunning, true);
      assert.deepEqual(deniedExternalRequests, []);
      acceptedTurns.push({
        turn: after.currentTurn,
        measuredPhases: roundTripReport(1000).filter((row) =>
          ["treasuryTurn", "corporationTurn", "partyOrgTurn"].includes(row.phase)
        ),
        durationMs: report.durationMs,
        health: result.health,
        deferred: deferredTurnWorkOutcome(),
        money: closingSnapshot.money,
        budget: closingSnapshot.budget,
      });
    }
    report.completeTurnAccepted = true;
  } finally {
    if (pause) {
      await pause();
      report.pausedWorld = await client
        .db()
        .collection("gameState")
        .findOne({ _id: "current" } as Record<string, unknown>, {
          projection: { currentTurn: 1, isActive: 1, isProcessing: 1 },
        });
    }
    report.externalRequests = deniedExternalRequests;
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
    await client.close();
    const pending = global._mongoClientPromise;
    global._mongoClientPromise = undefined;
    await (await pending?.catch(() => null))?.close();
    globalThis.fetch = originalFetch;
  }
  console.log(
    JSON.stringify({
      database,
      accepted: report.completeTurnAccepted,
      phases: phases.length,
      report: reportPath,
    })
  );
}
main().then(
  () => process.stdout.write("", () => process.exit(0)),
  (error) =>
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`, () =>
      process.exit(1)
    )
);
