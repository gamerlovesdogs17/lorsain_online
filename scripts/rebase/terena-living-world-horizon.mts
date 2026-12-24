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
const MEMORY_SAMPLE_MS = 250;

function parseArgs(argv: string[]) {
  const database = argv.find((value) => value.startsWith("--database="))?.split("=")[1];
  const throughTurn = Number(
    argv.find((value) => value.startsWith("--through-turn="))?.split("=")[1] ?? ""
  );
  const maxTurns = Number(
    argv.find((value) => value.startsWith("--max-turns="))?.split("=")[1] ?? "1300"
  );
  const horizonStartArg = argv
    .find((value) => value.startsWith("--horizon-start-turn="))
    ?.split("=")[1];
  const horizonStartTurn = horizonStartArg === undefined ? undefined : Number(horizonStartArg);
  const reportPath = argv.find((value) => value.startsWith("--report="))?.split("=")[1];
  const seed =
    argv.find((value) => value.startsWith("--seed="))?.split("=")[1] ?? "living-world-a1";
  const summaryPath = argv.find((value) => value.startsWith("--summary="))?.split("=")[1];
  const modeArg = argv.find((value) => value.startsWith("--mode="))?.split("=")[1];
  const mode = modeArg === "diagnostic" || argv.includes("--diagnostic") ? "diagnostic" : "qualify";
  const retentionDisabled = argv.includes("--retention=off");
  const known = argv.every(
    (value) =>
      value === "--diagnostic" ||
      value === "--retention=off" ||
      value.startsWith("--database=") ||
      value.startsWith("--through-turn=") ||
      value.startsWith("--horizon-start-turn=") ||
      value.startsWith("--max-turns=") ||
      value.startsWith("--report=") ||
      value.startsWith("--seed=") ||
      value.startsWith("--mode=") ||
      value.startsWith("--summary=")
  );
  assert.ok(known, "Unknown flag");
  assert.ok(
    !modeArg || modeArg === "qualify" || modeArg === "diagnostic",
    "--mode must be qualify or diagnostic"
  );
  assert.ok(!retentionDisabled || mode === "diagnostic", "--retention=off is diagnostic-only");
  assert.match(
    database ?? "",
    LIVING,
    "Supply --database=lorsain-2-dev-terena-processing-living-world-<id>"
  );
  assert.ok(
    Number.isSafeInteger(throughTurn) && throughTurn >= 2 && throughTurn <= 2000,
    "Supply --through-turn=N"
  );
  assert.ok(Number.isSafeInteger(maxTurns) && maxTurns >= 1, "--max-turns must be positive");
  assert.ok(
    horizonStartTurn === undefined ||
      (Number.isSafeInteger(horizonStartTurn) &&
        horizonStartTurn >= 1 &&
        horizonStartTurn < throughTurn),
    "--horizon-start-turn must be a positive turn before --through-turn"
  );
  return {
    database: database!,
    throughTurn,
    horizonStartTurn,
    maxTurns,
    reportPath,
    seed,
    mode,
    retentionDisabled,
    summaryPath,
  } as const;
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
    heldPresidentialElections,
  ] = await Promise.all([
    db.collection("gameState").findOne(
      { _id: "current" as never },
      {
        projection: {
          currentTurn: 1,
          nppTurnoverEnabled: 1,
          nppPartyRenewalEnabled: 1,
          nppAutonomyLevel: 1,
          isActive: 1,
        },
      }
    ),
    db
      .collection("states")
      .find({ countryId: "TER" }, { projection: { population: 1, gdp: 1 } })
      .toArray(),
    db
      .collection("governmentApprovals")
      .findOne(
        { _id: "TER" as never },
        { projection: { approvalRating: 1, activeNationalModifiers: 1 } }
      ),
    db
      .collection("elections")
      .aggregate([
        { $match: { countryId: "TER" } },
        {
          $group: {
            _id: {
              type: "$electionType",
              status: "$status",
              special: {
                $or: [
                  { $eq: ["$electionType", "special_terAssembly"] },
                  { $ne: [{ $ifNull: ["$terenaAssemblyVacancy", null] }, null] },
                ],
              },
            },
            n: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    db
      .collection("electedOfficials")
      .find(
        { countryId: "TER" },
        {
          projection: {
            officeType: 1,
            seatId: 1,
            party: 1,
            seatsHeld: 1,
            characterName: 1,
            nppId: 1,
            characterId: 1,
            state: 1,
            heldSinceTurn: 1,
            electedAt: 1,
            terenaAssemblyVacancy: 1,
          },
        }
      )
      .toArray(),
    db
      .collection("npps")
      .find(
        { countryId: "TER" },
        { projection: { retiredAt: 1, birthYear: 1, currentOffice: 1, sequentialId: 1 } }
      )
      .toArray(),
    db
      .collection("politicalParties")
      .find(
        { countryId: "TER" },
        { projection: { name: 1, sequentialId: 1, color: 1, dissolvedAt: 1 } }
      )
      .toArray(),
    db
      .collection("civilSocietyOrganizations")
      .find(
        { countryId: "TER" },
        {
          projection: {
            treasury: 1,
            capacity: 1,
            status: 1,
            leadership: 1,
            baseConstituents: 1,
            explicitMemberCount: 1,
            category: 1,
          },
        }
      )
      .toArray(),
    db
      .collection("civilSocietyCivicEvents")
      .aggregate([{ $match: { countryId: "TER" } }, { $group: { _id: "$status", n: { $sum: 1 } } }])
      .toArray(),
    db.collection("civilSocietyAdvocacy").countDocuments({ countryId: "TER" }),
    db.collection("newsPosts").countDocuments({}),
    db
      .collection("civilSocietyOpinionSnapshots")
      .find({ _id: { $regex: /^TER:/ } } as never)
      .sort({ _id: -1 })
      .limit(1)
      .toArray(),
    db
      .collection("federalBudget")
      .findOne({ _id: "TER" as never }, { projection: { fiscalYear: 1, currencyCode: 1 } }),
    db.collection("centralBanks").findOne(
      { _id: "TER" as never },
      {
        projection: {
          externalBroadMoney: 1,
          primeRate: 1,
          policyRate: 1,
          baseRate: 1,
          inflationHistory: { $slice: -2 },
          gdpGrowthHistory: { $slice: -2 },
          interestRateHistory: { $slice: -2 },
        } as never,
      }
    ),
    db.stats(),
    db.collection("turnLogs").countDocuments({}),
    db
      .collection("regionDemographics")
      .aggregate([
        { $match: { countryId: "TER" } },
        {
          $group: {
            _id: null,
            vectors: { $sum: 1 },
            male: { $sum: { $sum: "$ages.male" } },
            female: { $sum: { $sum: "$ages.female" } },
            populationFieldTotal: { $sum: "$totalPopulation" },
          },
        },
      ])
      .toArray(),
    db
      .collection("bills")
      .aggregate([{ $match: { countryId: "TER" } }, { $group: { _id: "$status", n: { $sum: 1 } } }])
      .toArray(),
    db
      .collection("countryGameStates")
      .findOne({ _id: "TER" as never }, { projection: { terenaJudicial: 1 } }),
    db.collection("elections").countDocuments({
      countryId: "TER",
      electionType: "president",
      status: "active",
      "terenaPresidentialMandate.ballotHold": { $exists: true },
    }),
  ]);

  const stateRows = states as Array<{ population?: number; gdp?: number }>;
  const population = stateRows.reduce((sum, row) => sum + (row.population ?? 0), 0);
  // Native states.gdp is stored in millions of the country's currency.
  const gdpMillions = stateRows.reduce((sum, row) => sum + (row.gdp ?? 0), 0);
  const currencyCode = (budget as { currencyCode?: string } | null)?.currencyCode ?? null;
  const currentYear = /^\d{4}-/.test(date) ? Number(date.slice(0, 4)) : null;
  const electedByType = new Map<string, number>();
  const assemblySeatsByParty = new Map<string, number>();
  let occupiedTerAssemblySeats = 0;
  let vacantPlaceholderRows = 0;
  let president: Record<string, unknown> | null = null;
  for (const row of officials) {
    const type = String(row.officeType ?? "unknown");
    const isVacantPlaceholder =
      row.characterName === "Vacant" && row.nppId == null && row.characterId == null;
    if (isVacantPlaceholder) {
      if (type === "terAssembly") vacantPlaceholderRows += Number(row.seatsHeld ?? 1);
      continue;
    }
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
  const partyNameById = new Map(
    parties.map((party) => [String(party.sequentialId), String(party.name ?? "Unaffiliated")])
  );
  const assemblyComposition = [...assemblySeatsByParty.entries()]
    .map(([id, seats]) => ({
      id,
      name: partyNameById.get(id) ?? (id === "independent" ? "Independent" : id),
      seats,
    }))
    .sort((a, b) => b.seats - a.seats || a.name.localeCompare(b.name));
  const retiredNpps = npps.filter((row) => row.retiredAt != null).length;
  const maxNppSequential = npps.reduce(
    (max: number, row) => Math.max(max, Number(row.sequentialId ?? 0)),
    0
  );
  const opinionRow = opinion[0] as Record<string, any> | undefined;
  const electionsByKind = elections.map((row: any) => ({
    type: row._id?.type,
    status: row._id?.status,
    special: Boolean(row._id?.special),
    count: row.n,
  }));
  const specialElectionsActive = electionsByKind
    .filter((row) => row.status === "active" && row.special)
    .reduce((sum, row) => sum + Number(row.count ?? 0), 0);
  const specialElectionsUpcoming = electionsByKind
    .filter((row) => row.status === "upcoming" && row.special)
    .reduce((sum, row) => sum + Number(row.count ?? 0), 0);
  const demo = demographics[0] as Record<string, any> | undefined;
  const demographicTotal =
    demo && Number.isFinite(demo.male) && Number.isFinite(demo.female)
      ? Math.round((Number(demo.male) + Number(demo.female)) * 100) / 100
      : null;
  const bankRow = bank as Record<string, any> | null;
  const latestRate = (history: unknown) => {
    if (!Array.isArray(history) || history.length === 0) return null;
    const last = history[history.length - 1] as { rate?: number } | undefined;
    return typeof last?.rate === "number" ? last.rate : null;
  };
  const orgRows = orgs as Array<Record<string, any>>;
  const totalTreasury = orgRows.reduce((sum, org) => sum + Number(org.treasury ?? 0), 0);
  const totalConstituents = orgRows.reduce(
    (sum, org) => sum + Number(org.baseConstituents ?? 0) + Number(org.explicitMemberCount ?? 0),
    0
  );

  return {
    turn,
    date,
    currentYear,
    population,
    currencyCode,
    gdpNominalMillions: Math.round(gdpMillions * 100) / 100,
    gdpNominal: Math.round(gdpMillions * 1_000_000 * 100) / 100,
    gdpPerCapitaNominal:
      population > 0 ? Math.round((gdpMillions * 1_000_000 * 100) / population) / 100 : null,
    approval: approvals?.approvalRating ?? null,
    president,
    partyIds: parties.map((party) => String(party.sequentialId)),
    electedByType: Object.fromEntries(electedByType),
    assemblyFilledSeats: occupiedTerAssemblySeats,
    assemblyVacantSeats: Math.max(0, 420 - occupiedTerAssemblySeats),
    assemblyVacantPlaceholderRows: vacantPlaceholderRows,
    assemblySpecialElectionsActive: specialElectionsActive,
    assemblySpecialElectionsUpcoming: specialElectionsUpcoming,
    assemblyComposition,
    assembly: {
      totalSeats: 420,
      filledSeats: occupiedTerAssemblySeats,
      vacantSeats: Math.max(0, 420 - occupiedTerAssemblySeats),
      vacantPlaceholderRows,
      specialElectionsActive,
      specialElectionsUpcoming,
      composition: assemblyComposition,
    },
    heldPresidentialElections,
    npps: {
      total: npps.length,
      retired: retiredNpps,
      active: npps.length - retiredNpps,
      maxSequentialId: maxNppSequential,
    },
    parties: parties.length,
    elections: electionsByKind,
    civilSociety: {
      organizations: orgRows.length,
      activeOrganizations: orgRows.filter((org) => org.status !== "suspended").length,
      totalTreasury: Math.round(totalTreasury * 100) / 100,
      organizationsWithTreasury: orgRows.filter((org) => Number(org.treasury ?? 0) > 0).length,
      totalConstituents,
      averageCapacity:
        orgRows.length > 0
          ? Math.round(
              (orgRows.reduce((sum, org) => sum + Number(org.capacity ?? 0), 0) / orgRows.length) *
                100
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
    monetary: bankRow
      ? {
          currencyCode,
          externalBroadMoney: bankRow.externalBroadMoney ?? null,
          primeRate: bankRow.primeRate ?? null,
          policyRate: bankRow.policyRate ?? bankRow.baseRate ?? bankRow.primeRate ?? null,
          inflationRate: latestRate(bankRow.inflationHistory),
          nominalGdpGrowthRate: latestRate(bankRow.gdpGrowthHistory),
          policyInterestRate: latestRate(bankRow.interestRateHistory) ?? bankRow.primeRate ?? null,
        }
      : null,
    demographics: demo
      ? {
          vectors: demo.vectors ?? null,
          total: demographicTotal,
          male: Math.round(Number(demo.male ?? 0) * 100) / 100,
          female: Math.round(Number(demo.female ?? 0) * 100) / 100,
          populationFieldTotal: demo.populationFieldTotal ?? 0,
        }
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
      indexSize: (stats as { indexSize?: number }).indexSize ?? null,
      avgObjSize: (stats as { avgObjSize?: number }).avgObjSize ?? null,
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

async function collectStorageBreakdown(db: Db) {
  const names = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((row) => row.name)
    .filter((name) => !name.startsWith("system."));
  const rows: Array<Record<string, unknown>> = [];
  for (const name of names) {
    try {
      const stats = await db.command({ collStats: name });
      rows.push({
        collection: name,
        documents: stats.count ?? null,
        dataSize: stats.size ?? null,
        storageSize: stats.storageSize ?? null,
        indexSize: stats.totalIndexSize ?? null,
        indexes: stats.nindexes ?? null,
      });
    } catch {
      /* Ignore a collection dropped during snapshot. */
    }
  }
  rows.sort((a, b) => Number(b.storageSize ?? 0) - Number(a.storageSize ?? 0));
  return {
    collections: rows.length,
    totalDataSize: rows.reduce((sum, row) => sum + Number(row.dataSize ?? 0), 0),
    totalStorageSize: rows.reduce((sum, row) => sum + Number(row.storageSize ?? 0), 0),
    totalIndexSize: rows.reduce((sum, row) => sum + Number(row.indexSize ?? 0), 0),
    top: rows.slice(0, 25),
  };
}

function compactSummary(report: Record<string, unknown>) {
  const snapshots = (report.snapshots as Snapshot[] | undefined) ?? [];
  const turns = (report.turns as Array<Record<string, any>> | undefined) ?? [];
  const final = snapshots.length ? snapshots[snapshots.length - 1] : null;
  return {
    database: report.database,
    mode: report.mode,
    sourceRevision: report.sourceRevision,
    seed: report.seed,
    startedAt: report.startedAt,
    finishedAt: report.finishedAt,
    startTurn: report.startTurn,
    horizonStartTurn: report.horizonStartTurn,
    horizonStartCivilDate: report.horizonStartCivilDate,
    throughTurn: report.throughTurn,
    horizonYearsTarget: report.horizonYearsTarget,
    targetCivilDate: report.targetCivilDate,
    horizon: report.horizon,
    processing: report.processing,
    invariants: report.invariants,
    qualification: report.qualification,
    recovery: report.recovery,
    retention: report.retention,
    workerMemory: report.workerMemory,
    firstSignificantFailure: report.firstSignificantFailure,
    failureEvents: report.failureEvents,
    completed: report.completed,
    qualified: report.qualified,
    turnsProcessed: report.turnsProcessed,
    turnCount: turns.length,
    failure: report.failure,
    finalState: report.finalState,
    finalCivilDate: report.finalCivilDate,
    finalMetrics: final
      ? {
          turn: final.turn,
          date: final.date,
          currentYear: final.currentYear,
          population: final.population,
          currencyCode: final.currencyCode,
          gdpNominalMillions: final.gdpNominalMillions,
          gdpNominal: final.gdpNominal,
          gdpPerCapitaNominal: final.gdpPerCapitaNominal,
          approval: final.approval,
          president: final.president,
          assembly: final.assembly,
          heldPresidentialElections: final.heldPresidentialElections,
          npps: final.npps,
          civilSociety: final.civilSociety,
          opinion: final.opinion,
          monetary: final.monetary,
          demographics: final.demographics,
          storage: final.storage,
          flags: final.flags,
        }
      : null,
    storageByCollection: report.storageByCollection,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const {
    database,
    throughTurn,
    horizonStartTurn: horizonStartArg,
    maxTurns,
    seed,
    mode,
    retentionDisabled,
  } = args;
  const reportPath =
    args.reportPath ??
    `docs/rebase/evidence/terena-living-world-${database.replace("lorsain-2-dev-terena-processing-", "")}-t${throughTurn}.json`;
  const summaryPath = args.summaryPath ?? reportPath.replace(/\.json$/, ".summary.json");

  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  process.env.AHD_TURN_RESILIENCE_STAGE = "2";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET", "INTERNAL_API_KEY"])
    process.env[key] = randomBytes(32).toString("hex");

  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  const turns: Array<Record<string, unknown>> = [];
  const snapshots: Snapshot[] = [];
  const failureEvents: Array<Record<string, unknown>> = [];
  const report: Record<string, unknown> = {
    database,
    mode,
    scope:
      "Stage 7 Living World native long-horizon simulation on an isolated clone with NPP turnover and party renewal enabled",
    sourceRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    seed,
    throughTurn,
    startedAt: new Date().toISOString(),
    turns,
    snapshots,
    failure: null,
    firstSignificantFailure: null,
    failureEvents,
    horizon: null,
    processing: null,
    invariants: null,
    qualification: null,
    recovery: null,
    retention: null,
    workerMemory: null,
    completed: false,
    qualified: false,
  };
  let stop: (() => Promise<unknown>) | undefined;
  let manifestRunId: string | null = null;
  let importMs = 0;
  let rssAfterImportBytes = 0;
  let heapAfterImportBytes = 0;
  let heapTotalAfterImportBytes = 0;
  let externalAfterImportBytes = 0;
  let arrayBuffersAfterImportBytes = 0;
  const retentionSummary = {
    turnsDrained: 0,
    drainedTurns: 0,
    skippedTurns: 0,
    failedTurns: 0,
    ledgerEntries: 0,
    bankMoneyMoves: 0,
    compactedMoneyMoves: 0,
    receiptPasses: 0,
    prunedTurns: 0,
    deletedChunks: 0,
    skipped: {} as Record<string, number>,
    failures: [] as Array<{ turn: number; message: string }>,
  };
  const bootMemory = process.memoryUsage();
  let peakRssBytes = bootMemory.rss;
  let peakHeapUsedBytes = bootMemory.heapUsed;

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
    const horizonStartTurn = horizonStartArg ?? startTurn;
    assert.ok(horizonStartTurn <= startTurn, "Horizon start cannot be after the current turn");
    report.horizonStartTurn = horizonStartTurn;
    report.startingYear = initial!.startingYear ?? 2028;
    report.startingYearAtTurn = null;
    report.horizonStartCivilDate = null;
    report.horizonYearsTarget = Math.round((throughTurn - horizonStartTurn) / TURNS_PER_YEAR);
    console.log(`[living-world] ${database} start turn ${startTurn} -> target ${throughTurn}`);

    const importStartedAt = Date.now();
    const { getDb } = await import("../../src/lib/mongodb");
    const db = await getDb();
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { startTurnSystem, stopTurnSystem, processTurn } =
      await import("../../src/lib/turnSystem");
    const { terenaLivingWorldProcessingRefusal } =
      await import("../../src/lib/countries/ter/processingQualification");
    const { drainDeferredTurnWork, pendingDeferredTurnWork, deferredTurnWorkOutcome } =
      await import("../../src/lib/turn/deferredTurnWork");
    const { drainRetentionBacklog } = await import("../../src/lib/retention/maintenance");
    const { installTurnWorkerStopHandlers, isTurnLoopStopRequested, turnLoopStopReason } =
      await import("../../src/lib/turn/turnLoopStop");
    installTurnWorkerStopHandlers();
    const { terenaCivilDateAtTurn } =
      await import("../../src/lib/countries/ter/rules/presidentialElection");
    importMs = Date.now() - importStartedAt;
    const afterImport = process.memoryUsage();
    rssAfterImportBytes = afterImport.rss;
    heapAfterImportBytes = afterImport.heapUsed;
    heapTotalAfterImportBytes = afterImport.heapTotal;
    externalAfterImportBytes = afterImport.external;
    arrayBuffersAfterImportBytes = afterImport.arrayBuffers;
    peakRssBytes = Math.max(peakRssBytes, afterImport.rss);
    peakHeapUsedBytes = Math.max(peakHeapUsedBytes, afterImport.heapUsed);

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
    report.horizonStartCivilDate = terenaCivilDateAtTurn(horizonStartTurn, startingYear, clock);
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
      assert.notEqual(
        (globalThis as any)._ahdPostTurnScansRunning,
        true,
        "Post-turn scans did not finish"
      );
    };

    let processed = 0;
    snapshots.push(await collectSnapshot(db, startTurn, report.startingYearAtTurn as string));

    while (processed < maxTurns) {
      if (isTurnLoopStopRequested()) {
        console.log(
          `[living-world] graceful stop requested (${turnLoopStopReason() ?? "signal"}) after ${processed} turn(s)`
        );
        break;
      }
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
      let rssMbPeakDuringTurn = process.memoryUsage().rss;
      let heapUsedMbPeakDuringTurn = process.memoryUsage().heapUsed;
      let heapTotalMbPeakDuringTurn = process.memoryUsage().heapTotal;
      let externalMbPeakDuringTurn = process.memoryUsage().external;
      let arrayBuffersMbPeakDuringTurn = process.memoryUsage().arrayBuffers;
      const memorySampler = setInterval(() => {
        const sample = process.memoryUsage();
        rssMbPeakDuringTurn = Math.max(rssMbPeakDuringTurn, sample.rss);
        heapUsedMbPeakDuringTurn = Math.max(heapUsedMbPeakDuringTurn, sample.heapUsed);
        heapTotalMbPeakDuringTurn = Math.max(heapTotalMbPeakDuringTurn, sample.heapTotal);
        externalMbPeakDuringTurn = Math.max(externalMbPeakDuringTurn, sample.external);
        arrayBuffersMbPeakDuringTurn = Math.max(arrayBuffersMbPeakDuringTurn, sample.arrayBuffers);
        peakRssBytes = Math.max(peakRssBytes, sample.rss);
        peakHeapUsedBytes = Math.max(peakHeapUsedBytes, sample.heapUsed);
      }, MEMORY_SAMPLE_MS);
      let result: Awaited<ReturnType<typeof processTurn>>;
      let turnDurationMs: number | null = null;
      let retentionDurationMs: number | null = null;
      let retentionResult: Awaited<ReturnType<typeof drainRetentionBacklog>> | null = null;
      let retentionError: string | null = null;
      try {
        result = await processTurn();
        await until();
        turnDurationMs = Date.now() - startedAt;
        if (result.success && !retentionDisabled) {
          const retentionStartedAt = Date.now();
          try {
            retentionResult = await drainRetentionBacklog(db);
            retentionSummary.turnsDrained += 1;
            retentionSummary.ledgerEntries += retentionResult.ledgerEntries;
            retentionSummary.bankMoneyMoves += retentionResult.bankMoneyMoves;
            retentionSummary.compactedMoneyMoves += retentionResult.compactedMoneyMoves;
            retentionSummary.receiptPasses += retentionResult.receiptPasses;
            retentionSummary.prunedTurns += retentionResult.prunedTurns;
            retentionSummary.deletedChunks += retentionResult.deletedChunks;
            if (retentionResult.drained) {
              retentionSummary.drainedTurns += 1;
            } else {
              retentionSummary.skippedTurns += 1;
              const reason = retentionResult.skipped ?? "pass-cap";
              retentionSummary.skipped[reason] = (retentionSummary.skipped[reason] ?? 0) + 1;
            }
          } catch (error) {
            retentionSummary.failedTurns += 1;
            retentionError = error instanceof Error ? error.message : String(error);
            retentionSummary.failures.push({ turn: result.turn, message: retentionError });
          }
          retentionDurationMs = Date.now() - retentionStartedAt;
        }
      } finally {
        clearInterval(memorySampler);
      }
      const durationMs = turnDurationMs ?? Date.now() - startedAt;
      const afterTurn = process.memoryUsage();
      rssMbPeakDuringTurn = Math.max(rssMbPeakDuringTurn, afterTurn.rss);
      heapUsedMbPeakDuringTurn = Math.max(heapUsedMbPeakDuringTurn, afterTurn.heapUsed);
      heapTotalMbPeakDuringTurn = Math.max(heapTotalMbPeakDuringTurn, afterTurn.heapTotal);
      externalMbPeakDuringTurn = Math.max(externalMbPeakDuringTurn, afterTurn.external);
      arrayBuffersMbPeakDuringTurn = Math.max(arrayBuffersMbPeakDuringTurn, afterTurn.arrayBuffers);
      peakRssBytes = Math.max(peakRssBytes, afterTurn.rss);
      peakHeapUsedBytes = Math.max(peakHeapUsedBytes, afterTurn.heapUsed);
      const row = {
        turn: result.turn,
        expected,
        durationMs,
        success: result.success,
        message: result.message,
        warnings: result.warnings ?? [],
        health: result.health,
        memory: {
          peakRssMbDuringTurn: Math.round((rssMbPeakDuringTurn / 1048576) * 10) / 10,
          peakHeapUsedMbDuringTurn: Math.round((heapUsedMbPeakDuringTurn / 1048576) * 10) / 10,
          peakHeapTotalMbDuringTurn: Math.round((heapTotalMbPeakDuringTurn / 1048576) * 10) / 10,
          peakExternalMbDuringTurn: Math.round((externalMbPeakDuringTurn / 1048576) * 10) / 10,
          peakArrayBuffersMbDuringTurn:
            Math.round((arrayBuffersMbPeakDuringTurn / 1048576) * 10) / 10,
          rssMbAfterTurn: Math.round((afterTurn.rss / 1048576) * 10) / 10,
          heapUsedMbAfterTurn: Math.round((afterTurn.heapUsed / 1048576) * 10) / 10,
          heapTotalMbAfterTurn: Math.round((afterTurn.heapTotal / 1048576) * 10) / 10,
          externalMbAfterTurn: Math.round((afterTurn.external / 1048576) * 10) / 10,
          arrayBuffersMbAfterTurn: Math.round((afterTurn.arrayBuffers / 1048576) * 10) / 10,
        },
        ...(retentionResult ? { retention: retentionResult } : {}),
        ...(retentionError ? { retentionError } : {}),
        ...(retentionDurationMs != null ? { retentionDurationMs } : {}),
      };
      turns.push(row);
      processed += 1;
      const turnHealth =
        (result.health as { qualification?: string } | undefined)?.qualification ?? null;
      const turnWarnings = result.warnings ?? [];
      if (!result.success || result.turn !== expected) {
        const post = await gameStateCollection(db).findOne({ _id: "current" });
        const date = terenaCivilDateAtTurn(
          Math.max(1, post?.currentTurn ?? expected),
          startingYear,
          clock
        );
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
        const fatalEvent = {
          expectedTurn: expected,
          kind: "turn-failure",
          turn: result.turn,
          message: result.message,
          warnings: turnWarnings,
          health: result.health,
        };
        failureEvents.push(fatalEvent);
        if (!report.firstSignificantFailure) report.firstSignificantFailure = fatalEvent;
        report.failure = fatalEvent;
        console.log(`[living-world] FAILED at expected turn ${expected}: ${result.message}`);
        break;
      }
      const date = terenaCivilDateAtTurn(result.turn, startingYear, clock);
      const snapshot = await collectSnapshot(db, result.turn, date);
      snapshots.push(snapshot);
      const deferredFailed = deferredTurnWorkOutcome().failed !== deferredBefore.failed;
      const deferredPending = pendingDeferredTurnWork() !== 0;
      if (turnWarnings.length > 0 || (turnHealth && turnHealth !== "passing")) {
        const warningEvent = {
          expectedTurn: expected,
          kind: "turn-health",
          turn: result.turn,
          message: result.message,
          warnings: turnWarnings,
          health: result.health,
        };
        failureEvents.push(warningEvent);
        if (!report.firstSignificantFailure) report.firstSignificantFailure = warningEvent;
        if (!report.failure && mode === "qualify") report.failure = warningEvent;
      }
      if (deferredFailed) {
        const event = {
          expectedTurn: expected,
          kind: "deferred-failure",
          turn: result.turn,
          message: "Deferred post-turn work reported a failure",
        };
        failureEvents.push(event);
        if (!report.firstSignificantFailure) report.firstSignificantFailure = event;
        if (!report.failure && mode === "qualify") report.failure = event;
      }
      if (deferredPending) {
        const event = {
          expectedTurn: expected,
          kind: "deferred-pending",
          turn: result.turn,
          message: "Deferred post-turn work still pending",
        };
        failureEvents.push(event);
        if (!report.firstSignificantFailure) report.firstSignificantFailure = event;
        if (!report.failure && mode === "qualify") report.failure = event;
      }
      const retentionEvent = retentionError
        ? {
            expectedTurn: expected,
            kind: "retention-failure",
            turn: result.turn,
            message: retentionError,
          }
        : retentionResult && !retentionResult.drained
          ? {
              expectedTurn: expected,
              kind: "retention-incomplete",
              turn: result.turn,
              message: `Retention backlog remains (${retentionResult.skipped ?? "pass cap"})`,
            }
          : null;
      if (retentionEvent) {
        failureEvents.push(retentionEvent);
        if (!report.firstSignificantFailure) report.firstSignificantFailure = retentionEvent;
        if (!report.failure && mode === "qualify") report.failure = retentionEvent;
      }
      if (turnWarnings.length) {
        console.log(`[living-world] turn ${result.turn} warnings: ${JSON.stringify(turnWarnings)}`);
      }
      console.log(
        `[living-world] turn ${result.turn} ${date} ok ${durationMs}ms gdpMillions=${snapshot.gdpNominalMillions} pop=${snapshot.population} approval=${snapshot.approval} npps=${(snapshot.npps as any).active}/${(snapshot.npps as any).retired} retired parties=${snapshot.parties} storage=${Math.round((snapshot.storage as any).storageSize / 1048576)}MB health=${turnHealth ?? "unknown"}`
      );
      if (report.failure) break;
    }

    const finalState = await gameStateCollection(db).findOne({ _id: "current" });
    const finalCivilDate = finalState
      ? terenaCivilDateAtTurn(finalState.currentTurn ?? 1, startingYear, clock)
      : null;
    report.finalState = finalState
      ? {
          currentTurn: finalState.currentTurn,
          isActive: finalState.isActive,
          nppTurnoverEnabled: finalState.nppTurnoverEnabled ?? null,
          nppPartyRenewalEnabled: finalState.nppPartyRenewalEnabled ?? null,
        }
      : null;
    report.finalCivilDate = finalCivilDate;
    report.turnsProcessed = turns.filter((row) => row.success === true).length;
    const horizonReached = (finalState?.currentTurn ?? 0) >= throughTurn;
    const horizonYearsReached = finalState
      ? Math.round(
          ((finalState.currentTurn ?? horizonStartTurn) - horizonStartTurn) / (TURNS_PER_YEAR / 100)
        ) / 100
      : 0;
    report.horizonYearsReached = horizonYearsReached;
    report.horizon = {
      requestedThroughTurn: throughTurn,
      horizonStartTurn,
      horizonStartCivilDate: report.horizonStartCivilDate,
      reachedTurn: finalState?.currentTurn ?? null,
      targetCivilDate: targetDate,
      finalCivilDate,
      reached: horizonReached,
      yearsReached: horizonYearsReached,
    };

    let finalSnapshot = (snapshots[snapshots.length - 1] as Snapshot | undefined) ?? null;
    if (!finalSnapshot || finalSnapshot.turn !== (finalState?.currentTurn ?? startTurn)) {
      try {
        finalSnapshot = await collectSnapshot(
          db,
          finalState?.currentTurn ?? startTurn,
          finalCivilDate ?? String(report.startingYearAtTurn)
        );
      } catch {
        /* Keep the last captured snapshot when the final read fails. */
      }
    }
    const snap = (finalSnapshot ?? {}) as Record<string, any>;
    const unhealthyTurns = turns.filter((row) => {
      const value = row as Record<string, any>;
      return (
        value.success !== true ||
        value.turn !== value.expected ||
        (value.warnings?.length ?? 0) > 0 ||
        (value.health?.qualification && value.health.qualification !== "passing")
      );
    });
    const lastTurn = turns[turns.length - 1] as Record<string, any> | undefined;
    const lastTurnHealthy =
      !lastTurn ||
      (lastTurn.success === true &&
        (lastTurn.warnings?.length ?? 0) === 0 &&
        (!lastTurn.health?.qualification || lastTurn.health.qualification === "passing"));
    const checks: Array<{ name: string; passed: boolean; detail?: unknown }> = [];
    const check = (name: string, passed: boolean, detail?: unknown) => {
      checks.push(detail === undefined ? { name, passed } : { name, passed, detail });
    };
    const assembly = snap.assembly ?? {};
    const demo = snap.demographics ?? null;
    const monetary = snap.monetary ?? null;
    const presidentParty = snap.president?.party ?? null;
    const partyIds: string[] = Array.isArray(snap.partyIds) ? snap.partyIds.map(String) : [];
    const presidentPartyValid =
      presidentParty == null ||
      presidentParty === "independent" ||
      partyIds.includes(String(presidentParty));
    check("horizon reached", horizonReached, {
      reachedTurn: finalState?.currentTurn ?? null,
      requestedThroughTurn: throughTurn,
    });
    check(
      "no fatal processing failures",
      turns.every((row) => {
        const value = row as Record<string, any>;
        return value.success === true && value.turn === value.expected;
      })
    );
    check("turn health passing", unhealthyTurns.length === 0, {
      unhealthyTurns: unhealthyTurns.length,
    });
    check("president present", snap.president != null);
    check("president party valid", presidentPartyValid, { party: presidentParty });
    check("no held presidential election", Number(snap.heldPresidentialElections ?? 0) === 0, {
      heldPresidentialElections: snap.heldPresidentialElections ?? null,
    });
    check(
      "assembly seats accounted",
      Number(assembly.filledSeats ?? 0) + Number(assembly.vacantPlaceholderRows ?? 0) === 420,
      {
        filledSeats: assembly.filledSeats ?? null,
        vacantPlaceholderRows: assembly.vacantPlaceholderRows ?? null,
      }
    );
    check(
      "assembly composition excludes vacant placeholders",
      !(assembly.composition ?? []).some(
        (row: { id?: string; name?: string }) => row.id === "Vacant" || row.name === "Vacant"
      )
    );
    check(
      "active special elections bounded by vacancies",
      Number(assembly.specialElectionsActive ?? 0) <= Number(assembly.vacantSeats ?? 0) &&
        (Number(assembly.vacantSeats ?? 0) > 0 ||
          Number(assembly.specialElectionsActive ?? 0) === 0),
      {
        active: assembly.specialElectionsActive ?? null,
        vacantSeats: assembly.vacantSeats ?? null,
      }
    );
    check(
      "demographic cohorts match population",
      demo != null &&
        typeof demo.total === "number" &&
        Math.abs(demo.total - Number(snap.population ?? 0)) <=
          Math.max(100, Number(snap.population ?? 0) * 0.001),
      { demographicTotal: demo?.total ?? null, population: snap.population ?? null }
    );
    check(
      "gdp and per-capita output positive",
      Number(snap.gdpNominalMillions ?? 0) > 0 && Number(snap.gdpPerCapitaNominal ?? 0) > 0,
      {
        gdpNominalMillions: snap.gdpNominalMillions ?? null,
        gdpPerCapitaNominal: snap.gdpPerCapitaNominal ?? null,
      }
    );
    check(
      "monetary prime rate present",
      monetary != null &&
        typeof monetary.primeRate === "number" &&
        Number.isFinite(monetary.primeRate),
      { primeRate: monetary?.primeRate ?? null }
    );
    check("active NPP population", Number(snap.npps?.active ?? 0) > 0, {
      active: snap.npps?.active ?? null,
    });
    check(
      "civil society organizations active",
      Number(snap.civilSociety?.activeOrganizations ?? 0) > 0,
      { activeOrganizations: snap.civilSociety?.activeOrganizations ?? null }
    );
    const invariantsPassed = checks.every((row) => row.passed);
    const passedFullQualification =
      horizonReached &&
      failureEvents.length === 0 &&
      unhealthyTurns.length === 0 &&
      invariantsPassed;
    const terminalStateChecks = checks.filter(
      (row) => row.name !== "turn health passing" && row.name !== "no fatal processing failures"
    );
    const recovered =
      failureEvents.length > 0 && lastTurnHealthy && terminalStateChecks.every((row) => row.passed);
    report.processing = {
      turnsAttempted: turns.length,
      turnsSucceeded: turns.filter((row) => row.success === true).length,
      unhealthyTurns: unhealthyTurns.length,
      failureEventCount: failureEvents.length,
      deferredFailureCount: failureEvents.filter((event) =>
        String(event.kind).startsWith("deferred-")
      ).length,
      retentionFailureCount: failureEvents.filter((event) =>
        String(event.kind).startsWith("retention-")
      ).length,
    };
    report.retention = retentionSummary;
    report.invariants = { passed: invariantsPassed, checks };
    report.recovery = {
      hadFailures: failureEvents.length > 0,
      firstFailureTurn: (report.firstSignificantFailure as { turn?: number } | null)?.turn ?? null,
      lastFailureTurn:
        failureEvents.length > 0
          ? ((failureEvents[failureEvents.length - 1] as { turn?: number }).turn ?? null)
          : null,
      finalTurnHealthy: lastTurnHealthy,
      recovered,
    };
    const reasons: string[] = [];
    if (!horizonReached) {
      reasons.push(`Horizon not reached: turn ${finalState?.currentTurn ?? null} < ${throughTurn}`);
    }
    if (failureEvents.length > 0) {
      reasons.push(`${failureEvents.length} processing failure event(s) recorded`);
    }
    if (unhealthyTurns.length > 0) {
      reasons.push(`${unhealthyTurns.length} turn(s) had non-passing health or warnings`);
    }
    for (const row of checks) {
      if (!row.passed) reasons.push(`Invariant failed: ${row.name}`);
    }
    report.qualification = {
      mode,
      passedFullQualification,
      horizonReached,
      invariantsPassed,
      processingFailureCount: failureEvents.length,
      unhealthyTurnCount: unhealthyTurns.length,
      reasons,
    };
    report.completed = horizonReached;
    report.qualified = passedFullQualification;
    try {
      report.storageByCollection = await collectStorageBreakdown(db);
    } catch {
      report.storageByCollection = null;
    }
    await rawDb.collection("simRuns").updateOne(
      { _id: manifestId as never },
      {
        $set: {
          status: report.completed ? "completed" : "failed",
          qualified: report.qualified,
          finishedAt: new Date(),
          finalTurn: finalState?.currentTurn ?? null,
        },
      }
    );
    console.log(
      `[living-world] qualification mode=${mode} horizonReached=${horizonReached} qualified=${passedFullQualification} failures=${failureEvents.length} unhealthyTurns=${unhealthyTurns.length}`
    );
  } catch (error) {
    report.failure = {
      ...(report.failure && typeof report.failure === "object" ? (report.failure as object) : {}),
      message: error instanceof Error ? error.message : String(error),
    };
    console.error("[living-world] aborted:", error instanceof Error ? error.message : error);
  } finally {
    report.finishedAt = new Date().toISOString();
    report.retention = retentionSummary;
    const turnPeakRss = turns
      .map(
        (row) => (row as { memory?: { peakRssMbDuringTurn?: number } }).memory?.peakRssMbDuringTurn
      )
      .filter((value): value is number => typeof value === "number");
    const turnPeakHeap = turns
      .map(
        (row) =>
          (row as { memory?: { peakHeapUsedMbDuringTurn?: number } }).memory
            ?.peakHeapUsedMbDuringTurn
      )
      .filter((value): value is number => typeof value === "number");
    const median = (values: number[]) => {
      if (values.length === 0) return null;
      const sorted = [...values].sort((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 0
        ? Math.round(((sorted[middle - 1] + sorted[middle]) / 2) * 10) / 10
        : sorted[middle];
    };
    report.workerMemory = {
      importMs: Math.round(importMs),
      rssMbAfterImport: Math.round(rssAfterImportBytes / 1048576),
      heapUsedMbAfterImport: Math.round(heapAfterImportBytes / 1048576),
      heapTotalMbAfterImport: Math.round(heapTotalAfterImportBytes / 1048576),
      externalMbAfterImport: Math.round(externalAfterImportBytes / 1048576),
      arrayBuffersMbAfterImport: Math.round(arrayBuffersAfterImportBytes / 1048576),
      peakRssMb: Math.round(peakRssBytes / 1048576),
      peakHeapUsedMb: Math.round(peakHeapUsedBytes / 1048576),
      sampleIntervalMs: MEMORY_SAMPLE_MS,
      turnPeakRssMb: turnPeakRss.length
        ? {
            min: Math.min(...turnPeakRss),
            median: median(turnPeakRss),
            max: Math.max(...turnPeakRss),
          }
        : null,
      turnPeakHeapUsedMb: turnPeakHeap.length
        ? {
            min: Math.min(...turnPeakHeap),
            median: median(turnPeakHeap),
            max: Math.max(...turnPeakHeap),
          }
        : null,
    };
    try {
      if (manifestRunId) {
        await client
          .db(database)
          .collection("simRuns")
          .updateOne(
            { _id: manifestRunId as never },
            {
              $set: {
                status: report.completed ? "completed" : "failed",
                qualified: report.qualified ?? false,
                finishedAt: new Date(),
              },
            }
          );
      }
    } catch {
      /* Best effort manifest close-out. */
    }
    mkdirSync(dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    mkdirSync(dirname(summaryPath), { recursive: true });
    writeFileSync(summaryPath, `${JSON.stringify(compactSummary(report), null, 2)}\n`);
    console.log(`[living-world] report written to ${reportPath}`);
    console.log(`[living-world] compact summary written to ${summaryPath}`);
    if (stop) await stop().catch(() => {});
    await client.close().catch(() => {});
  }
  const outcomeQualification = report.qualification as {
    passedFullQualification?: boolean;
  } | null;
  const horizonReachedOutcome = report.completed === true;
  const qualifiedOutcome = outcomeQualification?.passedFullQualification === true;
  process.exitCode =
    (report.mode ?? mode) === "diagnostic"
      ? horizonReachedOutcome
        ? 0
        : 1
      : qualifiedOutcome
        ? 0
        : 1;
}

await main();
process.exit(process.exitCode ?? 0);
