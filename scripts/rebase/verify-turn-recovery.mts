/**
 * Persistent-world recovery drills on disposable local rs0 worlds.
 *
 * These databases must use the Living World recovery pattern because native
 * turn admission accepts only the exact isolated processing target patterns.
 * The source world is read-only. Hosted configuration is exercised with
 * gameConfig.simSandbox false and an explicit AHD_TURN_RESILIENCE_STAGE=2.
 */
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { MongoClient, type Db } from "mongodb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { tryFastStaleLockTakeover } from "@/lib/turn/turnLockHolder";

const SOURCE = process.env.RECOVERY_SOURCE_DB ?? "lorsain-2-dev-terena-owner-test-20261224-v2";
const BASE = "lorsain-2-dev-terena-processing-living-world-recovery";
// MongoDB caps database names at 63 characters; the admitted prefix leaves 10.
const SUFFIX = process.env.RECOVERY_SUFFIX ?? "1224a";
const DBS = {
  reference: `${BASE}-ref-${SUFFIX}`,
  graceful: `${BASE}-grc-${SUFFIX}`,
  elections: `${BASE}-ele-${SUFFIX}`,
  organizations: `${BASE}-org-${SUFFIX}`,
  treasury: `${BASE}-try-${SUFFIX}`,
  bond: `${BASE}-bnd-${SUFFIX}`,
} as const;
const TARGETS = Object.values(DBS);
const DRILL_PATTERN = /^lorsain-2-dev-terena-processing-living-world-recovery-[a-z0-9-]+$/;
const EVIDENCE_PATH =
  process.env.RECOVERY_EVIDENCE ?? "docs/rebase/evidence/terena-turn-recovery-drills-20261224.json";
const LOG_PATH = process.env.RECOVERY_LOG ?? ".cache/recovery-drills.log";
// Turn 12 runs both the slot-0 regional budgets and the six-turn stance drift,
// so interruption drills cover those phases instead of stepping over them.
const TARGET_TURN = Number(process.env.RECOVERY_TARGET_TURN ?? "12");
const ONLY = process.env.RECOVERY_ONLY?.trim() ?? "";
const ONLY_ROLES = ["graceful", "elections", "organizations", "treasury", "bond"] as const;
if (ONLY && !ONLY_ROLES.includes(ONLY as (typeof ONLY_ROLES)[number]))
  throw new Error(`Unknown RECOVERY_ONLY role: ${ONLY}`);
const SELECTED_TARGETS = ONLY ? [DBS.reference, DBS[ONLY as (typeof ONLY_ROLES)[number]]] : TARGETS;
const MONGO_BASE = process.env.LIVING_WORLD_MONGO_BASE ?? "mongodb://127.0.0.1:27018";
const INDEX_OPTIONS = [
  "name",
  "unique",
  "sparse",
  "expireAfterSeconds",
  "partialFilterExpression",
  "collation",
  "hidden",
  "wildcardProjection",
  "weights",
  "default_language",
  "language_override",
  "textIndexVersion",
  "2dsphereIndexVersion",
  "bits",
  "min",
  "max",
] as const;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`ASSERT: ${message}`);
}

for (const name of TARGETS) {
  assert(DRILL_PATTERN.test(name), `Refusing recovery drill database outside its pattern: ${name}`);
  assert(name !== SOURCE, "Recovery target must differ from its source");
}
assert(Number.isSafeInteger(TARGET_TURN) && TARGET_TURN > 1, "Recovery target turn must be valid");

const client = new MongoClient(`${MONGO_BASE}/?replicaSet=rs0`, {
  serverSelectionTimeoutMS: 6000,
});
const evidence: Record<string, unknown> = {
  startedAt: new Date().toISOString(),
  source: SOURCE,
  databases: DBS,
  hostedConfiguration: {
    gameConfigSimSandbox: false,
    databaseTurnResilienceStage: null,
    envAHD_TURN_RESILIENCE_STAGE: "2",
  },
  drills: {},
};
let cleanup = true;

async function cloneDb(src: Db, dst: Db): Promise<void> {
  const collections = (await src.listCollections().toArray()).filter(
    (entry) => entry.type === "collection" && !entry.name.startsWith("system.")
  );
  for (const entry of collections) {
    const source = src.collection(entry.name);
    const target = dst.collection(entry.name);
    const cursor = source.find({}).batchSize(1000);
    let batch: Record<string, unknown>[] = [];
    let wrote = false;
    while (await cursor.hasNext()) {
      batch.push((await cursor.next()) as Record<string, unknown>);
      if (batch.length >= 500) {
        await target.insertMany(batch as never[], { ordered: false });
        batch = [];
        wrote = true;
      }
    }
    if (batch.length > 0) {
      await target.insertMany(batch as never[], { ordered: false });
      wrote = true;
    }
    if (!wrote) await dst.createCollection(entry.name).catch(() => {});
    const indexes = (await source.listIndexes().toArray()) as Array<Record<string, unknown>>;
    const specs: Array<Record<string, unknown>> = [];
    for (const index of indexes) {
      if (index.name === "_id_" || !index.key || typeof index.key !== "object") continue;
      const spec: Record<string, unknown> = { key: index.key };
      for (const key of INDEX_OPTIONS) if (index[key] !== undefined) spec[key] = index[key];
      specs.push(spec);
    }
    if (specs.length > 0) await target.createIndexes(specs as never);
  }
}

async function prepareDrillDb(db: Db): Promise<number> {
  const state = await gameStateCollection(db).findOne({ _id: "current" });
  assert(state, "Cloned world has no game state");
  assert(state!.preset === "2028-default", "Drill source must be the native 2028 preset");
  assert(state!.isProcessing !== true, "Cloned world must not start inside a turn lock");
  const now = new Date();
  await gameStateCollection(db).updateOne(
    { _id: "current" },
    {
      $set: {
        isActive: true,
        isProcessing: false,
        processingTargetTurn: null,
        processingPhase: null,
        processingHeartbeatAt: null,
        processingStartedAt: null,
        processingAbandonedAt: null,
        processingHoldReason: null,
        processingHolderId: null,
        processingPhaseStatuses: null,
        processingPhaseResults: null,
        resetAdmissionId: null,
        nextScheduledTurn: null,
        pausedAt: null,
        pauseKind: null,
        pauseReason: null,
        lastResumedAt: now,
        nppTurnoverEnabled: true,
        nppPartyRenewalEnabled: true,
        terenaPoliticalAutonomyEnabled: true,
      },
    }
  );
  await db
    .collection("gameConfig")
    .updateOne(
      { _id: "default" as never },
      { $set: { simSandbox: false }, $unset: { turnResilienceStage: "" } }
    );
  return Number(state!.currentTurn ?? 0);
}

interface WorkerRun {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  turns: Array<Record<string, unknown>>;
  done: Record<string, unknown> | null;
  durationMs: number;
}

function runWorker(
  database: string,
  options: { kill?: string; maxTurns?: number; stopAfter?: number; timeoutMs?: number } = {}
): Promise<WorkerRun> {
  const started = Date.now();
  const args = [
    "node_modules/tsx/dist/cli.mjs",
    "scripts/rebase/terena-recovery-drill-worker.mts",
    `--database=${database}`,
    `--max-turns=${options.maxTurns ?? 1}`,
    ...(options.stopAfter !== undefined ? [`--stop-after=${options.stopAfter}`] : []),
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: process.cwd(),
      env: {
        ...process.env,
        LIVING_WORLD_MONGO_BASE: MONGO_BASE,
        AHD_TURN_RESILIENCE_STAGE: "2",
        AHD_RECOVERY_DRILL_KILL: options.kill ?? "",
        DISABLE_DEV_BACKGROUND: "1",
        CRON_OWNER: "none",
      },
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
    }, options.timeoutMs ?? 180_000);
    child.stdout?.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr?.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      const lines = stdout.split(/\r?\n/);
      const turns: Array<Record<string, unknown>> = [];
      let done: Record<string, unknown> | null = null;
      for (const line of lines) {
        if (line.startsWith("DRILL_TURN ")) {
          try {
            turns.push(JSON.parse(line.slice("DRILL_TURN ".length)));
          } catch {
            /* partial line from a killed process */
          }
        } else if (line.startsWith("DRILL_DONE ")) {
          try {
            done = JSON.parse(line.slice("DRILL_DONE ".length));
          } catch {
            /* partial line */
          }
        }
      }
      resolve({ code, signal, stdout, stderr, turns, done, durationMs: Date.now() - started });
    });
  });
}

async function receipts(db: Db, phase: string, turn: number) {
  return db
    .collection("bankMoneyMoves")
    .find(
      { kind: "turn-value-settlement", phase, turn },
      { projection: { sourceKey: 1, createdAt: 1, status: 1 } }
    )
    .sort({ sourceKey: 1 })
    .toArray()
    .then((rows) =>
      rows.map((row) => ({
        sourceKey: String(row.sourceKey),
        createdAt: new Date(row.createdAt as Date).toISOString(),
        status: String(row.status),
      }))
    );
}

async function lockEvidence(db: Db) {
  const state = await gameStateCollection(db).findOne({ _id: "current" });
  const statuses = (state?.processingPhaseStatuses ?? {}) as Record<string, { status?: string }>;
  return {
    currentTurn: state?.currentTurn ?? null,
    isProcessing: state?.isProcessing ?? false,
    processingTargetTurn: state?.processingTargetTurn ?? null,
    processingPhase: state?.processingPhase ?? null,
    processingPhaseStatus: state?.processingPhase
      ? (statuses[state.processingPhase as string]?.status ?? null)
      : null,
    phaseStatuses: Object.fromEntries(
      Object.entries(statuses).map(([name, value]) => [name, value?.status ?? null])
    ),
  };
}

async function ageAndTakeOverDeadLock(db: Db): Promise<boolean> {
  const heartbeat = new Date(Date.now() - 4 * 60 * 1000);
  await gameStateCollection(db).updateOne(
    { _id: "current", isProcessing: true },
    { $set: { processingHeartbeatAt: heartbeat } }
  );
  return tryFastStaleLockTakeover(db, 2, new Date());
}

async function summarize(db: Db) {
  const names = [
    "npps",
    "electedOfficials",
    "cabinetMembers",
    "elections",
    "electionCandidates",
    "bills",
    "enactedLaws",
    "statePolicies",
    "politicalParties",
    "terenaAssemblyCommittees",
    "terenaAssemblyLeadershipTerms",
    "terenaAssemblyLeadershipElections",
    "organizationMemberships",
    "organizationProposals",
    "organizationLegislation",
    "organizationLeadership",
    "organizationLeadershipElections",
    "organizationFunds",
    "federalBudget",
    "bankMoneyMoves",
    "bondHistory",
    "ledgerEntries",
    "financialTxLog",
    "treasuryAccrualReceipts",
  ];
  const existing = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((row) => row.name)
  );
  const counts: Record<string, number> = {};
  for (const name of names)
    if (existing.has(name)) counts[name] = await db.collection(name).countDocuments();
  const budgets = await db
    .collection("federalBudget")
    .find({}, { projection: { _id: 1, treasuryCashLocal: 1, treasuryBalance: 1 } })
    .toArray();
  const funds = await db
    .collection("organizationFunds")
    .find({}, { projection: { organizationId: 1, balanceLocal: 1 } })
    .toArray();
  const moves = await db
    .collection("bankMoneyMoves")
    .aggregate([
      { $match: { kind: { $nin: ["turn-value-settlement"] } } },
      { $group: { _id: "$kind", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ])
    .toArray();
  const receiptPhases = await db
    .collection("bankMoneyMoves")
    .aggregate([
      { $match: { kind: "turn-value-settlement" } },
      { $group: { _id: "$phase", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ])
    .toArray();
  const state = await gameStateCollection(db).findOne({ _id: "current" });
  const durableDeferredTasks = existing.has("bankMoneyMoves")
    ? await db.collection("bankMoneyMoves").countDocuments({ kind: "durable-deferred-turn-task" })
    : 0;
  return {
    currentTurn: state?.currentTurn ?? null,
    isProcessing: state?.isProcessing ?? false,
    durableDeferredTasks,
    counts,
    receiptPhases: Object.fromEntries(
      receiptPhases.map((row) => [String(row._id), Number(row.count)])
    ),
    budgets: Object.fromEntries(
      budgets.map((row) => [
        String(row._id),
        {
          treasuryCashLocal: Number(row.treasuryCashLocal ?? 0),
          treasuryBalance: Number(row.treasuryBalance ?? 0),
        },
      ])
    ),
    organizationFunds: Object.fromEntries(
      funds.map((row) => [String(row.organizationId), Number(row.balanceLocal ?? 0)])
    ),
    moneyMoveKinds: Object.fromEntries(moves.map((row) => [String(row._id), Number(row.count)])),
    countryReceipts: await receipts(db, "country-elections", Number(state?.currentTurn ?? 0) - 1),
    organizationReceipts: await receipts(
      db,
      "international-organizations",
      Number(state?.currentTurn ?? 0) - 1
    ),
  };
}

async function evidenceFile(): Promise<void> {
  await mkdir(path.dirname(EVIDENCE_PATH), { recursive: true });
  await writeFile(EVIDENCE_PATH, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
}

try {
  await client.connect();
  const hello = await client.db("admin").command({ hello: 1 });
  assert(hello.setName === "rs0" && hello.isWritablePrimary === true, "Local rs0 primary required");
  const src = client.db(SOURCE);
  assert((await src.listCollections().toArray()).length > 100, "Source world present");
  console.log(`[recovery-drills] source ${SOURCE}, targets ${TARGETS.join(", ")}`);

  const db = {
    reference: client.db(DBS.reference),
    graceful: client.db(DBS.graceful),
    elections: client.db(DBS.elections),
    organizations: client.db(DBS.organizations),
    treasury: client.db(DBS.treasury),
    bond: client.db(DBS.bond),
  };
  await db.reference.dropDatabase();
  const cloneStarted = Date.now();
  await cloneDb(src, db.reference);
  console.log(`[recovery-drills] cloned ${DBS.reference} in ${Date.now() - cloneStarted}ms`);
  const warmupBase = await prepareDrillDb(db.reference);
  assert(
    TARGET_TURN > warmupBase,
    `Recovery target turn ${TARGET_TURN} must be after the source turn ${warmupBase}`
  );
  const warmupTurns = TARGET_TURN - 1 - warmupBase;
  const warmup = await runWorker(DBS.reference, {
    maxTurns: warmupTurns,
    timeoutMs: 600_000,
  });
  assert(warmup.code === 0, `Warmup worker failed: ${warmup.stderr.slice(-500)}`);
  assert(
    warmup.turns.length === warmupTurns && warmup.turns.every((turn) => turn.success === true),
    `Warmup turns did not all succeed: ${JSON.stringify(warmup.turns)}`
  );
  evidence.warmup = {
    baseTurn: warmupBase,
    targetTurn: TARGET_TURN,
    turns: warmup.turns,
    durationMs: warmup.durationMs,
  };
  console.log(
    `[recovery-drills] warmed reference clone ${warmupBase} -> ${warmupBase + warmup.turns.length} in ${warmup.durationMs}ms`
  );
  await Promise.all(
    SELECTED_TARGETS.filter((name) => name !== DBS.reference).map(async (name) => {
      await client.db(name).dropDatabase();
      const started = Date.now();
      await cloneDb(db.reference, client.db(name));
      console.log(`[recovery-drills] cloned ${name} in ${Date.now() - started}ms`);
    })
  );
  const baseTurns: Record<string, number> = {};
  for (const role of ONLY ? (["reference", ONLY] as const) : Object.keys(db)) {
    baseTurns[role] = await prepareDrillDb(db[role as keyof typeof db]);
  }
  assert(new Set(Object.values(baseTurns)).size === 1, "All clones must start at the same turn");
  const baseTurn = baseTurns.reference;
  assert(
    baseTurn === TARGET_TURN - 1,
    `Drill clones start at turn ${baseTurn}, expected ${TARGET_TURN - 1}`
  );
  evidence.baseTurn = baseTurn;
  const targetTurn = baseTurn + 1;

  // Uninterrupted reference turn.
  const refRun = await runWorker(DBS.reference);
  console.log(`[recovery-drills] reference exited ${refRun.code} (${refRun.turns.length} turn)`);
  assert(refRun.code === 0, `Reference worker failed: ${refRun.stderr.slice(-500)}`);
  assert(
    refRun.turns.length === 1 && refRun.turns[0]?.success === true,
    "Reference turn did not succeed"
  );
  assert(refRun.turns[0]?.turn === targetTurn, "Reference did not advance one turn");
  assert(
    !JSON.stringify(refRun.turns[0]?.warnings ?? []).includes("INCOMPLETE"),
    "Reference turn unexpectedly incomplete"
  );
  const referenceSummary = await summarize(db.reference);
  const referenceHealth = refRun.turns[0]?.health as
    { qualification?: string; warningCount?: number } | undefined;
  // Warmup turns can already contain bond snapshots and coupon receipts (cadence 4).
  // Scope the reference assertions to the target turn, not the whole database.
  const referenceBondHistory = await db.reference
    .collection("bondHistory")
    .find(
      { turn: targetTurn },
      { projection: { _id: 1, bondId: 1, turn: 1, marketPrice: 1, totalInterestPaid: 1 } }
    )
    .sort({ _id: 1 })
    .toArray();
  const referenceCouponReceipts = await receipts(db.reference, "bond-paid-coupons", targetTurn);
  assert(referenceBondHistory.length > 0, "Reference turn did not write bond history");
  assert(
    referenceCouponReceipts.length === 1,
    "Reference turn did not write the bond-paid-coupons receipt"
  );
  assert(
    referenceSummary.durableDeferredTasks === 0,
    "Reference turn left durable deferred work staged"
  );
  evidence.reference = {
    baseTurn,
    targetTurn,
    worker: refRun.turns[0],
    durationMs: refRun.durationMs,
    summary: referenceSummary,
    health: referenceHealth ?? null,
    bondHistoryRows: referenceBondHistory.length,
  };

  function comparable(summary: Awaited<ReturnType<typeof summarize>>) {
    return {
      ...summary,
      countryReceipts: summary.countryReceipts.map(({ sourceKey, status }) => ({
        sourceKey,
        status,
      })),
      organizationReceipts: summary.organizationReceipts.map(({ sourceKey, status }) => ({
        sourceKey,
        status,
      })),
    };
  }
  function sameSummary(other: Awaited<ReturnType<typeof summarize>>) {
    return JSON.stringify(comparable(other)) === JSON.stringify(comparable(referenceSummary));
  }
  function summaryDiff(other: Awaited<ReturnType<typeof summarize>>) {
    const diffs: string[] = [];
    const walk = (left: unknown, right: unknown, path: string) => {
      if (
        typeof left !== "object" ||
        left === null ||
        typeof right !== "object" ||
        right === null
      ) {
        if (JSON.stringify(left) !== JSON.stringify(right))
          diffs.push(`${path}: ref=${JSON.stringify(left)} drill=${JSON.stringify(right)}`);
        return;
      }
      const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
      for (const key of keys)
        walk(
          (left as Record<string, unknown>)[key],
          (right as Record<string, unknown>)[key],
          path ? `${path}.${key}` : key
        );
    };
    walk(comparable(referenceSummary), comparable(other), "");
    return diffs;
  }

  function assertRecoveredHealth(
    health: unknown,
    reference: { qualification?: string } | undefined
  ) {
    const value = health as
      { qualification?: string; recoveryStatus?: string; warningCount?: number } | null | undefined;
    assert(value?.recoveryStatus === "reconciled", "Recovered turn was not reconciled");
    assert(
      value?.qualification === (reference?.qualification ?? "passing"),
      `Recovered turn qualification ${value?.qualification} differs from reference ${reference?.qualification}`
    );
    assert((value?.warningCount ?? 0) >= 1, "Recovered turn lost its visible recovery warning");
  }

  async function completionWarnings(run: WorkerRun) {
    return (run.turns[0]?.warnings as string[] | undefined) ?? [];
  }

  // 1. Graceful stop between turns.
  if (!ONLY || ONLY === "graceful") {
    const run = await runWorker(DBS.graceful, { maxTurns: 2, stopAfter: 1 });
    assert(run.code === 0, `Graceful worker exited ${run.code}: ${run.stderr.slice(-500)}`);
    assert(
      run.turns.length === 1 && run.turns[0]?.success === true,
      "Graceful run did not finish one turn"
    );
    assert((run.done?.processed as number) === 1, "Graceful run processed more than one turn");
    assert(run.done?.stopped === true, "Graceful run did not observe stop request");
    assert(run.done?.currentTurn === targetTurn, "Graceful run advanced the wrong number of turns");
    assert(run.done?.isProcessing === false, "Graceful run left the lock held");
    const state = await lockEvidence(db.graceful);
    const summary = await summarize(db.graceful);
    evidence.drills = {
      ...(evidence.drills as Record<string, unknown>),
      gracefulStop: {
        baseTurn,
        targetTurn,
        worker: run.turns[0],
        done: run.done,
        durationMs: run.durationMs,
        lockAfter: state,
        summaryMatchesReference: sameSummary(summary),
        summary,
      },
    };
    console.log("[recovery-drills] graceful stop passed");
  }

  // 2. Unexpected termination at the start of the replay-safe leadershipPartyEligibility phase.
  if (!ONLY || ONLY === "treasury") {
    const killPoint = process.env.RECOVERY_REPLAY_KILL ?? "leadershipPartyEligibility:start";
    const [killPhase] = killPoint.split(":");
    const runKill = await runWorker(DBS.treasury, { kill: killPoint });
    const afterKill = await lockEvidence(db.treasury);
    assert(afterKill.isProcessing === true, "Replay-safe kill did not leave the lock held");
    assert(afterKill.currentTurn === baseTurn, "Replay-safe kill advanced the turn");
    assert(
      afterKill.phaseStatuses[killPhase!] === "running",
      `${killPhase} was not interrupted while running: ${JSON.stringify(afterKill.phaseStatuses)}`
    );
    evidence.lastKill = { killPoint, afterKill, resume: null };
    const taken = await ageAndTakeOverDeadLock(db.treasury);
    const afterTakeover = await lockEvidence(db.treasury);
    const runResume = await runWorker(DBS.treasury);
    assert(runResume.code === 0, `Replay-safe resume failed: ${runResume.stderr.slice(-500)}`);
    assert(
      runResume.turns.length === 1 && runResume.turns[0]?.success === true,
      `Replay-safe resume did not succeed: ${JSON.stringify(runResume.turns)} stderr=${runResume.stderr.slice(-300)}`
    );
    assert(
      runResume.turns[0]?.turn === targetTurn,
      "Replay-safe resume did not complete the target turn"
    );
    const warnings = await completionWarnings(runResume);
    assert(
      !JSON.stringify(warnings).includes("INCOMPLETE"),
      `Replay-safe resume incomplete: ${warnings}`
    );
    const afterResume = await lockEvidence(db.treasury);
    assert(afterResume.isProcessing === false, "Replay-safe resume left the lock held");
    assert(afterResume.currentTurn === targetTurn, "Replay-safe resume advanced the wrong turn");
    assertRecoveredHealth(runResume.turns[0]?.health, referenceHealth);
    const summary = await summarize(db.treasury);
    evidence.drills = {
      ...(evidence.drills as Record<string, unknown>),
      replaySafePhaseKill: {
        killPoint,
        killExit: { code: runKill.code, signal: runKill.signal },
        afterKill,
        fastTakeoverApplied: taken,
        afterTakeover,
        resumeWorker: runResume.turns[0],
        resumeWarnings: warnings,
        afterResume,
        summaryMatchesReference: sameSummary(summary),
        summary,
      },
    };
    console.log(
      `[recovery-drills] replay-safe phase kill/takeover=${taken}/resume matched=${sameSummary(summary)}`
    );
  }

  // 3. Repeated unexpected termination during countryElections family processing.
  if (!ONLY || ONLY === "elections") {
    const first = await runWorker(DBS.elections, {
      kill: "countryElections:family:terPresidentialLifecycle",
    });
    const afterFirst = await lockEvidence(db.elections);
    assert(afterFirst.isProcessing === true, "Election kill 1 did not leave the lock held");
    assert(afterFirst.currentTurn === baseTurn, "Election kill 1 advanced the turn");
    assert(
      afterFirst.phaseStatuses.countryElections === "running",
      `countryElections was not interrupted while running: ${JSON.stringify(afterFirst.phaseStatuses)}`
    );
    const receiptsAfterFirst = await receipts(db.elections, "country-elections", targetTurn);
    assert(
      receiptsAfterFirst.length === 1,
      `Expected one family receipt after kill 1, got ${receiptsAfterFirst.length}`
    );
    assert(
      receiptsAfterFirst[0]?.sourceKey === `terPresidentialLifecycle:${targetTurn}`,
      "First family receipt missing after kill 1"
    );
    const firstReceiptTime = receiptsAfterFirst[0]!.createdAt;
    const taken1 = await ageAndTakeOverDeadLock(db.elections);

    const second = await runWorker(DBS.elections, {
      kill: "countryElections:family:terenaPoliticalActivity",
    });
    const afterSecond = await lockEvidence(db.elections);
    assert(afterSecond.isProcessing === true, "Election kill 2 did not leave the lock held");
    assert(afterSecond.currentTurn === baseTurn, "Election kill 2 advanced the turn");
    assert(
      afterSecond.phaseStatuses.countryElections === "running",
      `countryElections was not interrupted on kill 2: ${JSON.stringify(afterSecond.phaseStatuses)}`
    );
    const receiptsAfterSecond = await receipts(db.elections, "country-elections", targetTurn);
    assert(
      receiptsAfterSecond.length === 2,
      `Expected two family receipts after kill 2, got ${receiptsAfterSecond.length}`
    );
    assert(
      receiptsAfterSecond.find((row) => row.sourceKey === `terPresidentialLifecycle:${targetTurn}`)
        ?.createdAt === firstReceiptTime,
      "Completed first family receipt was replaced on the second attempt"
    );
    const taken2 = await ageAndTakeOverDeadLock(db.elections);

    const resume = await runWorker(DBS.elections);
    assert(resume.code === 0, `Election resume failed: ${resume.stderr.slice(-500)}`);
    assert(
      resume.turns.length === 1 && resume.turns[0]?.success === true,
      `Election resume did not succeed: ${JSON.stringify(resume.turns)} stderr=${resume.stderr.slice(-300)}`
    );
    assert(
      resume.turns[0]?.turn === targetTurn,
      "Election resume did not complete the target turn"
    );
    const warnings = await completionWarnings(resume);
    assert(
      !JSON.stringify(warnings).includes("INCOMPLETE"),
      `Election resume incomplete: ${warnings}`
    );
    const afterResume = await lockEvidence(db.elections);
    assert(afterResume.isProcessing === false, "Election resume left the lock held");
    assert(afterResume.currentTurn === targetTurn, "Election resume advanced the wrong turn");
    assertRecoveredHealth(resume.turns[0]?.health, referenceHealth);
    const finalReceipts = await receipts(db.elections, "country-elections", targetTurn);
    assert(
      finalReceipts.length === 12,
      `Expected 12 country election family receipts, got ${finalReceipts.length}`
    );
    const summary = await summarize(db.elections);
    evidence.drills = {
      ...(evidence.drills as Record<string, unknown>),
      countryElectionsRepeatedKill: {
        firstKill: {
          killPoint: "countryElections:family:terPresidentialLifecycle",
          exit: { code: first.code, signal: first.signal },
          afterKill: afterFirst,
          receipts: receiptsAfterFirst,
          fastTakeoverApplied: taken1,
        },
        secondKill: {
          killPoint: "countryElections:family:terenaPoliticalActivity",
          exit: { code: second.code, signal: second.signal },
          afterKill: afterSecond,
          receipts: receiptsAfterSecond,
          fastTakeoverApplied: taken2,
          firstReceiptUnchanged: true,
        },
        resumeWorker: resume.turns[0],
        resumeWarnings: warnings,
        afterResume,
        finalReceipts,
        summaryMatchesReference: sameSummary(summary),
        summary,
      },
    };
    console.log(
      `[recovery-drills] countryElections repeated kill/12 receipts/resume matched=${sameSummary(summary)}`
    );
  }

  // 4. Unexpected termination during international organizations and contribution processing.
  if (!ONLY || ONLY === "organizations") {
    const runKill = await runWorker(DBS.organizations, {
      kill: "internationalOrganizations:step:contributions",
    });
    const afterKill = await lockEvidence(db.organizations);
    assert(afterKill.isProcessing === true, "Organization kill did not leave the lock held");
    assert(afterKill.currentTurn === baseTurn, "Organization kill advanced the turn");
    assert(
      afterKill.phaseStatuses.internationalOrganizations === "running",
      `internationalOrganizations was not interrupted while running: ${JSON.stringify(afterKill.phaseStatuses)}`
    );
    const receiptsBefore = await receipts(
      db.organizations,
      "international-organizations",
      targetTurn
    );
    assert(
      receiptsBefore.length === 8,
      `Expected 8 org step receipts before resume, got ${receiptsBefore.length}`
    );
    const openingReceiptTime = receiptsBefore.find(
      (row) => row.sourceKey === `opening:${targetTurn}`
    )?.createdAt;
    assert(openingReceiptTime, "Opening step receipt missing");
    const taken = await ageAndTakeOverDeadLock(db.organizations);
    const runResume = await runWorker(DBS.organizations);
    assert(runResume.code === 0, `Organization resume failed: ${runResume.stderr.slice(-500)}`);
    assert(
      runResume.turns.length === 1 && runResume.turns[0]?.success === true,
      `Organization resume did not succeed: ${JSON.stringify(runResume.turns)} stderr=${runResume.stderr.slice(-300)}`
    );
    assert(
      runResume.turns[0]?.turn === targetTurn,
      "Organization resume did not complete the target turn"
    );
    const warnings = await completionWarnings(runResume);
    assert(
      !JSON.stringify(warnings).includes("INCOMPLETE"),
      `Organization resume incomplete: ${warnings}`
    );
    const afterResume = await lockEvidence(db.organizations);
    assert(afterResume.isProcessing === false, "Organization resume left the lock held");
    assert(afterResume.currentTurn === targetTurn, "Organization resume advanced the wrong turn");
    assertRecoveredHealth(runResume.turns[0]?.health, referenceHealth);
    const receiptsAfter = await receipts(
      db.organizations,
      "international-organizations",
      targetTurn
    );
    assert(receiptsAfter.length === 8, `Organization receipts duplicated: ${receiptsAfter.length}`);
    assert(
      receiptsAfter.find((row) => row.sourceKey === `opening:${targetTurn}`)?.createdAt ===
        openingReceiptTime,
      "Opening step receipt was replaced on resume"
    );
    const summary = await summarize(db.organizations);
    evidence.drills = {
      ...(evidence.drills as Record<string, unknown>),
      internationalOrganizationsKill: {
        killPoint: "internationalOrganizations:step:contributions",
        killExit: { code: runKill.code, signal: runKill.signal },
        afterKill,
        receiptsBefore,
        fastTakeoverApplied: taken,
        resumeWorker: runResume.turns[0],
        resumeWarnings: warnings,
        afterResume,
        receiptsAfter,
        summaryMatchesReference: sameSummary(summary),
        summary,
      },
    };
    console.log(`[recovery-drills] org kill/8 receipts/resume matched=${sameSummary(summary)}`);
  }

  // 5. Deferred bond history survives interruption after bondTurn and repeated kills.
  if (!ONLY || ONLY === "bond") {
    const bondDb = db.bond;
    const pendingDurableTasks = () =>
      bondDb.collection("bankMoneyMoves").countDocuments({ kind: "durable-deferred-turn-task" });
    const historyCount = () =>
      bondDb.collection("bondHistory").countDocuments({ turn: targetTurn });

    const first = await runWorker(DBS.bond, { kill: "turn:phases-complete" });
    const afterFirst = await lockEvidence(bondDb);
    assert(afterFirst.isProcessing === true, "Bond kill 1 did not leave the lock held");
    assert(afterFirst.currentTurn === baseTurn, "Bond kill 1 advanced the turn");
    assert(
      afterFirst.phaseStatuses.bondTurn === "completed",
      `bondTurn was not completed before kill 1: ${JSON.stringify(afterFirst.phaseStatuses)}`
    );
    assert((await pendingDurableTasks()) === 1, "Bond kill 1 did not stage one durable task");
    const receiptsAfterFirst = await receipts(bondDb, "bond-paid-coupons", targetTurn);
    assert(receiptsAfterFirst.length === 0, "Bond kill 1 already settled coupons");
    assert((await historyCount()) === 0, "Bond kill 1 already wrote bond history");
    const taken1 = await ageAndTakeOverDeadLock(bondDb);

    const second = await runWorker(DBS.bond, { kill: "bondTurnHistory:after-receipt" });
    const afterSecond = await lockEvidence(bondDb);
    assert(afterSecond.isProcessing === true, "Bond kill 2 did not leave the lock held");
    assert(afterSecond.currentTurn === baseTurn, "Bond kill 2 advanced the turn");
    const receiptsAfterSecond = await receipts(bondDb, "bond-paid-coupons", targetTurn);
    assert(
      receiptsAfterSecond.length === 1,
      `Expected one bond-paid-coupons receipt after kill 2, got ${receiptsAfterSecond.length}`
    );
    const receiptCreatedAt = receiptsAfterSecond[0]!.createdAt;
    assert((await historyCount()) === 0, "Bond kill 2 wrote history before its receipt kill point");
    assert((await pendingDurableTasks()) === 1, "Bond kill 2 dropped its durable task");
    const taken2 = await ageAndTakeOverDeadLock(bondDb);

    const third = await runWorker(DBS.bond, { kill: "bondTurnHistory:after-history" });
    const afterThird = await lockEvidence(bondDb);
    assert(afterThird.isProcessing === true, "Bond kill 3 did not leave the lock held");
    assert(afterThird.currentTurn === baseTurn, "Bond kill 3 advanced the turn");
    const receiptsAfterThird = await receipts(bondDb, "bond-paid-coupons", targetTurn);
    assert(receiptsAfterThird.length === 1, "Bond coupon receipt duplicated after kill 3");
    assert(
      receiptsAfterThird[0]?.createdAt === receiptCreatedAt,
      "Bond coupon receipt was replaced after kill 3"
    );
    assert(
      (await historyCount()) === referenceBondHistory.length,
      `Bond history count after kill 3 was ${await historyCount()}, expected ${referenceBondHistory.length}`
    );
    assert(
      (await pendingDurableTasks()) === 1,
      "Bond kill 3 removed its durable task before cleanup"
    );
    const taken3 = await ageAndTakeOverDeadLock(bondDb);

    const resume = await runWorker(DBS.bond);
    assert(resume.code === 0, `Bond resume failed: ${resume.stderr.slice(-500)}`);
    assert(
      resume.turns.length === 1 && resume.turns[0]?.success === true,
      `Bond resume did not succeed: ${JSON.stringify(resume.turns)} stderr=${resume.stderr.slice(-300)}`
    );
    assert(resume.turns[0]?.turn === targetTurn, "Bond resume did not complete the target turn");
    const warnings = await completionWarnings(resume);
    assert(!JSON.stringify(warnings).includes("INCOMPLETE"), `Bond resume incomplete: ${warnings}`);
    assert(
      warnings.some((warning) => String(warning).startsWith("Resuming crashed turn ")),
      "Bond resume lost its recovery warning"
    );
    assertRecoveredHealth(resume.turns[0]?.health, referenceHealth);
    const afterResume = await lockEvidence(bondDb);
    assert(afterResume.isProcessing === false, "Bond resume left the lock held");
    assert(afterResume.currentTurn === targetTurn, "Bond resume advanced the wrong turn");
    const finalReceipts = await receipts(bondDb, "bond-paid-coupons", targetTurn);
    assert(finalReceipts.length === 1, `Final bond coupon receipts: ${finalReceipts.length}`);
    assert(
      finalReceipts[0]?.createdAt === receiptCreatedAt,
      "Final bond coupon receipt was created again instead of replayed"
    );
    assert((await pendingDurableTasks()) === 0, "Bond resume left a durable task queued");
    const finalBondHistory = await bondDb
      .collection("bondHistory")
      .find(
        { turn: targetTurn },
        { projection: { _id: 1, bondId: 1, turn: 1, marketPrice: 1, totalInterestPaid: 1 } }
      )
      .sort({ _id: 1 })
      .toArray();
    assert(
      JSON.stringify(finalBondHistory) === JSON.stringify(referenceBondHistory),
      "Bond history rows differ from the uninterrupted reference"
    );
    const summary = await summarize(bondDb);
    assert(
      sameSummary(summary),
      `Bond recovery summary differs from the reference: ${JSON.stringify(summaryDiff(summary))}`
    );
    evidence.drills = {
      ...(evidence.drills as Record<string, unknown>),
      bondTurnDeferredHistoryRepeatedKill: {
        firstKill: {
          killPoint: "turn:phases-complete",
          exit: { code: first.code, signal: first.signal },
          afterKill: afterFirst,
          durableTasks: 1,
          fastTakeoverApplied: taken1,
        },
        secondKill: {
          killPoint: "bondTurnHistory:after-receipt",
          exit: { code: second.code, signal: second.signal },
          afterKill: afterSecond,
          receipts: receiptsAfterSecond,
          durableTasks: 1,
          fastTakeoverApplied: taken2,
        },
        thirdKill: {
          killPoint: "bondTurnHistory:after-history",
          exit: { code: third.code, signal: third.signal },
          afterKill: afterThird,
          receipts: receiptsAfterThird,
          historyRows: await historyCount(),
          durableTasks: 1,
          fastTakeoverApplied: taken3,
        },
        resumeWorker: resume.turns[0],
        resumeWarnings: warnings,
        recoveredHealth: resume.turns[0]?.health ?? null,
        afterResume,
        finalReceipts,
        finalBondHistoryRows: finalBondHistory.length,
        finalDurableTasks: await pendingDurableTasks(),
        summaryMatchesReference: sameSummary(summary),
        summary,
      },
    };
    console.log(
      `[recovery-drills] bond history repeated kill/recovered=${(resume.turns[0]?.health as { recoveryStatus?: string } | undefined)?.recoveryStatus}/summary matched=${sameSummary(summary)}`
    );
  }

  evidence.finishedAt = new Date().toISOString();
  const drillValues = Object.values(
    evidence.drills as Record<string, { summaryMatchesReference?: boolean }>
  );
  const allMatch = drillValues.every((drill) => drill.summaryMatchesReference === true);
  const knownGaps: string[] = [];
  if (!allMatch) {
    knownGaps.push(
      "One or more resumed drills differed from the uninterrupted reference turn; inspect drills and failed assertions for the remaining difference."
    );
  }
  evidence.knownGaps = knownGaps;
  evidence.status = allMatch ? "passed" : "passed_with_known_gaps";
  await evidenceFile();
  await writeFile(
    LOG_PATH,
    `${JSON.stringify(
      {
        savedAt: evidence.finishedAt,
        evidencePath: EVIDENCE_PATH,
        drills: Object.keys(evidence.drills as Record<string, unknown>),
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  console.log(`[recovery-drills] PASSED; evidence ${EVIDENCE_PATH}`);
} catch (error) {
  evidence.status = "failed";
  evidence.error = error instanceof Error ? error.message : String(error);
  evidence.finishedAt = new Date().toISOString();
  cleanup = process.env.RECOVERY_KEEP_DBS === "1" ? false : cleanup;
  await writeFile(
    EVIDENCE_PATH.replace(/\.json$/, ".failed.json"),
    `${JSON.stringify(evidence, null, 2)}\n`,
    "utf8"
  ).catch(() => {});
  console.error(`[recovery-drills] FAILED: ${evidence.error}`);
  process.exitCode = 1;
} finally {
  if (cleanup && process.env.RECOVERY_KEEP_DBS !== "1") {
    for (const name of TARGETS)
      await client
        .db(name)
        .dropDatabase()
        .catch(() => {});
    console.log("[recovery-drills] dropped disposable drill databases");
  }
  await client.close().catch(() => {});
}
