import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { MongoClient, type Db } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

/**
 * Native long-horizon Living World run on an explicitly isolated clone.
 * Drives the ordinary native turn host (processTurn) instead of mocking annual
 * progression, records a per-turn snapshot, and preserves any failure evidence.
 */
const LIVING = /^lorsain-2-dev-terena-processing-living-world-[a-z0-9-]+$/;
const TURNS_PER_YEAR = 48;

function parseArgs(argv: string[]) {
  const database = argv.find((value) => value.startsWith("--database="))?.split("=")[1];
  const throughTurn = Number(
    argv.find((value) => value.startsWith("--through-turn="))?.split("=")[1] ?? ""
  );
  const maxTurns = Number(
    argv.find((value) => value.startsWith("--max-turns="))?.split("=")[1] ?? "1300"
  );
  const reportPath = argv.find((value) => value.startsWith("--report="))?.split("=")[1];
  const seed = argv.find((value) => value.startsWith("--seed="))?.split("=")[1] ?? "living-world-a1";
  const known = argv.every(
    (value) =>
      value.startsWith("--database=") ||
      value.startsWith("--through-turn=") ||
      value.startsWith("--max-turns=") ||
      value.startsWith("--report=") ||
      value.startsWith("--seed=")
  );
  assert.ok(known, "Unknown flag");
  assert.match(database ?? "", LIVING, "Supply --database=lorsain-2-dev-terena-processing-living-world-<id>");
  assert.ok(
    Number.isSafeInteger(throughTurn) && throughTurn >= 2 && throughTurn <= 2000,
    "Supply --through-turn=N"
  );
  assert.ok(Number.isSafeInteger(maxTurns) && maxTurns >= 1, "--max-turns must be positive");
  return { database: database!, throughTurn, maxTurns, reportPath, seed };
}

type Snapshot = Record<string, unknown>;

async function collectSnapshot(db: Db, turn: number, date: string): Promise<Snapshot> {
  const [
    state,
    states,
    approvals,
    elections,
    officials,
    npps,
    parties,
    orgs,
    events,
    advocacy,
    news,
    opinion,
    budget,
    bank,
    stats,
    turnLogs,
    demographics,
    bills,
    judicial,
  ] = await Promise.all([
    db.collection("gameState").findOne({ _id: "current" as never }, { projection: { currentTurn: 1, nppTurnoverEnabled: 1, nppPartyRenewalEnabled: 1, nppAutonomyLevel: 1, isActive: 1 } }),
    db.collection("states").find({ countryId: "TER" }, { projection: { population: 1, gdp: 1 } }).toArray(),
    db.collection("governmentApprovals").findOne({ _id: "TER" as never }, { projection: { approvalRating: 1, activeNationalModifiers: 1 } }),
    db.collection("elections").aggregate([
      { $match: { countryId: "TER" } },
      { $group: { _id: { type: "$electionType", status: "$status" }, n: { $sum: 1 } } },
    ]).toArray(),
    db.collection("electedOfficials").find({ countryId: "TER" }, { projection: { officeType: 1, seatId: 1, party: 1, seatsHeld: 1, characterName: 1, nppId: 1, characterId: 1, state: 1, heldSinceTurn: 1, electedAt: 1 } }).toArray(),
    db.collection("npps").find({ countryId: "TER" }, { projection: { retiredAt: 1, birthYear: 1, currentOffice: 1, sequentialId: 1 } }).toArray(),
    db.collection("politicalParties").find({ countryId: "TER" }, { projection: { name: 1, sequentialId: 1, color: 1, dissolvedAt: 1 } }).toArray(),
    db.collection("civilSocietyOrganizations").find({ countryId: "TER" }, { projection: { treasury: 1, capacity: 1, status: 1, leadership: 1 } }).toArray(),
    db.collection("civilSocietyCivicEvents").aggregate([
      { $match: { countryId: "TER" } },
      { $group: { _id: "$status", n: { $sum: 1 } } },
    ]).toArray(),
    db.collection("civilSocietyAdvocacy").countDocuments({ countryId: "TER" }),
    db.collection("newsPosts").countDocuments({}),
    db.collection("civilSocietyOpinionSnapshots").find({ _id: { $regex: /^TER:/ } } as never).sort({ _id: -1 }).limit(1).toArray(),
    db.collection("federalBudget").findOne({ _id: "TER" as never }, { projection: { fiscalYear: 1, currencyCode: 1 } }),
    db.collection("centralBanks").findOne({ _id: "TER" as never }, { projection: { externalBroadMoney: 1, policyRate: 1, baseRate: 1 } }),
    db.stats(),
    db.collection("turnLogs").countDocuments({}),
    db.collection("regionDemographics").aggregate([
      { $match: { countryId: "TER" } },
      { $group: { _id: null, total: { $sum: "$totalPopulation" }, vectors: { $sum: 1 } } },
    ]).toArray(),
    db.collection("bills").aggregate([
      { $match: { countryId: "TER" } },
      { $group: { _id: "$status", n: { $sum: 1 } } },
    ]).toArray(),
    db.collection("countryGameStates").findOne({ _id: "TER" as never }, { projection: { terenaJudicial: 1 } }),
  ]);

  const stateRows = states as Array<{ population?: number; gdp?: number }>;
  const population = stateRows.reduce((sum, row) => sum + (row.population ?? 0), 0);
  const gdp = stateRows.reduce((sum, row) => sum + (row.gdp ?? 0), 0);
  const electedByType = new Map<string, number>();
  const assemblySeatsByParty = new Map<string, number>();
  let occupiedTerAssemblySeats = 0;
  let president: Record<string, unknown> | null = null;
  for (const row of officials) {
    const type = String(row.officeType ?? "unknown");
    electedByType.set(type, (electedByType.get(type) ?? 0) + 1);
    if (type === "terAssembly") {
      const held = Number(row.seatsHeld ?? 1);
      occupiedTerAssemblySeats += held;
      const party = String(row.party ?? "independent");
      assemblySeatsByParty.set(party, (assemblySeatsByParty.get(party) ?? 0) + held);
    }
    if (type === "president") {
      president = {
        name: row.characterName ?? null,
        party: row.party ?? null,
        isNPP: row.nppId != null && row.characterId == null,
      };
    }
  }
  const partyNameById = new Map(parties.map((party) => [String(party.sequentialId), String(party.name ?? "Unaffiliated")]));
  const assemblyComposition = [...assemblySeatsByParty.entries()]
    .map(([id, seats]) => ({ id, name: partyNameById.get(id) ?? id, seats }))
    .sort((a, b) => b.seats - a.seats);
  const retiredNpps = npps.filter((row) => row.retiredAt != null).length;
  const maxNppSequential = npps.reduce((max: number, row) => Math.max(max, Number(row.sequentialId ?? 0)), 0);
  const opinionRow = opinion[0] as Record<string, any> | undefined;

  return {
    turn,
    date,
    currentYear: state?.currentYear ?? null,
    population,
    gdp: Math.round(gdp),
    gdpPerCapita: population > 0 ? Math.round((gdp / population) * 100) / 100 : null,
    approval: approvals?.approvalRating ?? null,
    president,
    electedByType: Object.fromEntries(electedByType),
    assemblyFilledSeats: occupiedTerAssemblySeats,
    assemblyVacantSeats: Math.max(0, 420 - occupiedTerAssemblySeats),
    assemblyComposition,
    npps: {
      total: npps.length,
      retired: retiredNpps,
      active: npps.length - retiredNpps,
      maxSequentialId: maxNppSequential,
    },
    parties: parties.length,
    elections: elections.map((row: any) => ({ type: row._id?.type, status: row._id?.status, count: row.n })),
    civilSociety: {
      organizations: orgs.length,
      activeOrganizations: orgs.filter((org) => org.status !== "suspended").length,
      treasury: Math.round(orgs.reduce((sum: number, org) => sum + Number(org.treasury ?? 0), 0)),
      averageCapacity:
        orgs.length > 0
          ? Math.round(
              (orgs.reduce((sum: number, org) => sum + Number(org.capacity ?? 0), 0) / orgs.length) * 100
            ) / 100
          : null,
      events: Object.fromEntries(events.map((row: any) => [row._id, row.n])),
      advocacyRecords: advocacy,
      mediaPosts: news,
    },
    opinion: opinionRow
      ? {
          approval: opinionRow.national?.governmentApproval ?? null,
          trust: opinionRow.national?.institutionalTrust ?? null,
          uncertainty: opinionRow.uncertainty ?? null,
        }
      : null,
    budget,
    monetary: bank
      ? {
          externalBroadMoney: bank.externalBroadMoney ?? null,
          policyRate: bank.policyRate ?? bank.baseRate ?? null,
        }
      : null,
    demographics: demographics[0]
      ? { total: demographics[0].total ?? null, vectors: demographics[0].vectors ?? null }
      : null,
    bills: Object.fromEntries(bills.map((row: any) => [row._id, row.n])),
    judicial: {
      cases: judicial?.terenaJudicial?.cases?.length ?? 0,
      history: judicial?.terenaJudicial?.history?.length ?? 0,
    },
    storage: {
      collections: stats.collections,
      objects: stats.objects,
      dataSize: stats.dataSize,
      storageSize: stats.storageSize,
    },
    turnLogs,
    flags: state
      ? {
          nppTurnoverEnabled: state.nppTurnoverEnabled ?? null,
          nppPartyRenewalEnabled: state.nppPartyRenewalEnabled ?? null,
          nppAutonomyLevel: state.nppAutonomyLevel ?? null,
        }
      : null,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { database, throughTurn, maxTurns, seed } = args;
  const reportPath =
    args.reportPath ??
    `docs/rebase/evidence/terena-living-world-${database.replace("lorsain-2-dev-terena-processing-", "")}-t${throughTurn}.json`;

  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET", "INTERNAL_API_KEY"])
    process.env[key] = randomBytes(32).toString("hex");

  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  const turns: Array<Record<string, unknown>> = [];
  const snapshots: Snapshot[] = [];
  const report: Record<string, unknown> = {
    database,
    scope:
      "Stage 7 Living World native long-horizon simulation on an isolated clone with NPP turnover and party renewal enabled",
    sourceRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    seed,
    throughTurn,
    startedAt: new Date().toISOString(),
    turns,
    snapshots,
    failure: null,
  };
  let stop: (() => Promise<unknown>) | undefined;
  let manifestRunId: string | null = null;

  try {
    await client.connect();
    assertLocalReplicaPrimary(await client.db("admin").command({ hello: 1 }));
    const rawDb = client.db(database);
    const initial = await rawDb.collection("gameState").findOne({ _id: "current" as never });
    assert.ok(initial, "Living World database has no game state");
    assert.equal(initial!.preset, "2028-default", "Living World clone must be 2028-default");
    const startTurn = Number(initial!.currentTurn ?? 0);
    assert.ok(startTurn >= 1, "Living World clone has no current turn");
    report.startTurn = startTurn;
    report.startingYear = initial!.startingYear ?? 2028;
    report.startingYearAtTurn = null;
    report.horizonYearsTarget = Math.round((throughTurn - startTurn) / TURNS_PER_YEAR);
    console.log(`[living-world] ${database} start turn ${startTurn} -> target ${throughTurn}`);

    const { getDb } = await import("../../src/lib/mongodb");
    const db = await getDb();
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { startTurnSystem, stopTurnSystem, processTurn } = await import("../../src/lib/turnSystem");
    const { terenaLivingWorldProcessingRefusal } =
      await import("../../src/lib/countries/ter/processingQualification");
    const { drainDeferredTurnWork, pendingDeferredTurnWork, deferredTurnWorkOutcome } =
      await import("../../src/lib/turn/deferredTurnWork");
    const { terenaCivilDateAtTurn } =
      await import("../../src/lib/countries/ter/rules/presidentialElection");

    // A native simulation manifest gives the durable telemetry rows run identity.
    manifestRunId = `stage7-living-world-${database.replace("lorsain-2-dev-terena-processing-living-world-", "")}`;
    await rawDb.collection("simRuns").updateOne(
      { _id: manifestRunId as never },
      {
        $set: {
          runId: manifestRunId,
          dbName: database,
          seed,
          status: "running",
          startedAt: new Date(),
          source: { executedCommit: report.sourceRevision },
          preset: "2028-default",
        },
      },
      { upsert: true }
    );
    const manifestId = manifestRunId;

    const state0 = await gameStateCollection(db).findOne({ _id: "current" });
    assert.ok(state0, "No game state");
    const clock = {
      preIterationActive: state0!.preIteration?.active,
      preIterationTurns: state0!.preIterationTurns,
    };
    const startingYear = state0!.startingYear ?? 2028;
    report.startingYearAtTurn = terenaCivilDateAtTurn(startTurn, startingYear, clock);
    const targetDate = terenaCivilDateAtTurn(throughTurn, startingYear, clock);
    report.targetCivilDate = targetDate;

    const started = await startTurnSystem();
    assert.equal(started.success, true, started.message);
    stop = stopTurnSystem;

    const until = async () => {
      await drainDeferredTurnWork();
      const deadline = Date.now() + 90_000;
      while ((globalThis as any)._ahdPostTurnScansRunning && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 100));
      assert.notEqual((globalThis as any)._ahdPostTurnScansRunning, true, "Post-turn scans did not finish");
    };

    let processed = 0;
    snapshots.push(await collectSnapshot(db, startTurn, report.startingYearAtTurn as string));

    while (processed < maxTurns) {
      const state = await gameStateCollection(db).findOne({ _id: "current" });
      assert.ok(state, "Game state disappeared");
      if ((state!.currentTurn ?? 0) >= throughTurn) break;
      const expected = (state!.currentTurn ?? 0) + 1;
      const refusal = await terenaLivingWorldProcessingRefusal(db, state, {
        databaseName: database,
        expectedTurn: state!.currentTurn ?? 0,
      });
      if (refusal) throw new Error(`Processing refused before turn ${expected}: ${refusal}`);
      const deferredBefore = deferredTurnWorkOutcome();
      const startedAt = Date.now();
      const result = await processTurn();
      await until();
      const durationMs = Date.now() - startedAt;
      const row = {
        turn: result.turn,
        expected,
        durationMs,
        success: result.success,
        message: result.message,
        warnings: result.warnings ?? [],
        health: result.health,
      };
      turns.push(row);
      processed += 1;
      if (!result.success || result.turn !== expected) {
        const post = await gameStateCollection(db).findOne({ _id: "current" });
        const date = terenaCivilDateAtTurn(Math.max(1, post?.currentTurn ?? expected), startingYear, clock);
        report.failure = {
          expectedTurn: expected,
          turn: result.turn,
          message: result.message,
          warnings: result.warnings ?? [],
          state: post
            ? {
                currentTurn: post.currentTurn,
                isActive: post.isActive,
                processingPhase: post.processingPhase ?? null,
                processingTargetTurn: post.processingTargetTurn ?? null,
              }
            : null,
        };
        try {
          snapshots.push(await collectSnapshot(db, post?.currentTurn ?? expected, date));
        } catch {
          /* Failure evidence is already captured in report.failure. */
        }
        console.log(`[living-world] FAILED at expected turn ${expected}: ${result.message}`);
        break;
      }
      const post = await gameStateCollection(db).findOne({ _id: "current" });
      const date = terenaCivilDateAtTurn(result.turn, startingYear, clock);
      const snapshot = await collectSnapshot(db, result.turn, date);
      snapshots.push(snapshot);
      const deferredFailed = deferredTurnWorkOutcome().failed !== deferredBefore.failed;
      if (deferredFailed) {
        report.failure = {
          expectedTurn: expected,
          turn: result.turn,
          message: "Deferred post-turn work reported a failure",
          warnings: result.warnings ?? [],
        };
      }
      if (pendingDeferredTurnWork() !== 0) {
        report.failure = {
          expectedTurn: expected,
          turn: result.turn,
          message: "Deferred post-turn work still pending",
          warnings: result.warnings ?? [],
        };
      }
      if (result.warnings?.length) {
        console.log(`[living-world] turn ${result.turn} warnings: ${JSON.stringify(result.warnings)}`);
      }
      console.log(
        `[living-world] turn ${result.turn} ${date} ok ${durationMs}ms gdp=${snapshot.gdp} pop=${snapshot.population} approval=${snapshot.approval} npps=${(snapshot.npps as any).active}/${(snapshot.npps as any).retired} retired parties=${snapshot.parties} storage=${Math.round((snapshot.storage as any).storageSize / 1048576)}MB`
      );
      if (report.failure) break;
    }

    const finalState = await gameStateCollection(db).findOne({ _id: "current" });
    report.finalState = finalState
      ? {
          currentTurn: finalState.currentTurn,
          isActive: finalState.isActive,
          nppTurnoverEnabled: finalState.nppTurnoverEnabled ?? null,
          nppPartyRenewalEnabled: finalState.nppPartyRenewalEnabled ?? null,
        }
      : null;
    report.finalCivilDate = finalState
      ? terenaCivilDateAtTurn(finalState.currentTurn ?? 1, startingYear, clock)
      : null;
    report.turnsProcessed = turns.filter((row) => row.success).length;
    report.horizonYearsReached =
      finalState && startTurn
        ? Math.round(((finalState.currentTurn ?? startTurn) - startTurn) / (TURNS_PER_YEAR / 100)) /
          100
        : 0;
    report.completed = !report.failure && (finalState?.currentTurn ?? 0) >= throughTurn;
    await rawDb.collection("simRuns").updateOne(
      { _id: manifestId as never },
      {
        $set: {
          status: report.completed ? "completed" : "failed",
          finishedAt: new Date(),
          finalTurn: finalState?.currentTurn ?? null,
        },
      }
    );
  } catch (error) {
    report.failure = {
      ...(report.failure && typeof report.failure === "object" ? (report.failure as object) : {}),
      message: error instanceof Error ? error.message : String(error),
    };
    console.error("[living-world] aborted:", error instanceof Error ? error.message : error);
  } finally {
    report.finishedAt = new Date().toISOString();
    try {
      if (manifestRunId) {
        await client
          .db(database)
          .collection("simRuns")
          .updateOne(
            { _id: manifestRunId as never },
            { $set: { status: report.completed ? "completed" : "failed", finishedAt: new Date() } }
          );
      }
    } catch {
      /* Best effort manifest close-out. */
    }
    mkdirSync(dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`[living-world] report written to ${reportPath}`);
    if (stop) await stop().catch(() => {});
    await client.close().catch(() => {});
  }
  if (!report.completed && !report.failure) process.exitCode = 1;
}

await main();
process.exit(process.exitCode ?? 0);
