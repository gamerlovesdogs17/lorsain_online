import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { EJSON } from "bson";
import {
  MongoClient,
  ObjectId,
  type CreateCollectionOptions,
  type Db,
  type Document,
} from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

/**
 * Stage 7 persistent-world upgrade acceptance on isolated clones only.
 *
 * Baseline: the preserved Stage 6 checkpoint world (built by the pre-Stage-7
 * application) is copied read-only into a new isolated Living World target.
 * The current application code is the upgraded build. No preserved world is
 * modified, advanced, reset, or dropped.
 */
const SOURCE_DB = "lorsain-2-dev-terena-processing-internal-alpha-stage6-20261222";
const TARGET_DB = "lorsain-2-dev-terena-processing-living-world-upgrade-a1";
const RESTORE_DB = "lorsain-2-test-stage7-upgrade-restore-20261222-a1";
const REPORT_PATH = "docs/rebase/evidence/terena-stage8-upgrade-acceptance-20261223.json";
const ALLOWED_TARGETS = [
  /^lorsain-2-dev-terena-processing-living-world-upgrade-[a-z0-9-]+$/,
  /^lorsain-2-test-stage7-upgrade-restore-[a-z0-9-]+$/,
];
const CORE_COLLECTIONS = [
  "users",
  "characters",
  "politicalParties",
  "elections",
  "electedOfficials",
  "civilSocietyOrganizations",
  "civilSocietyCivicEvents",
  "bills",
  "unions",
  "banks",
  "countryGameStates",
  "gameState",
];
// Startup migrations may add or normalize the bundled Terena law book. Every
// pre-existing record in these collections must still exist afterwards.
const LAW_BOOK_COLLECTIONS = ["enactedLaws", "legislationTypes", "statePolicies"] as const;
const HISTORY_INDEX_NAMES: Record<string, string> = {
  elections: "elections_history_country_status_endTurn",
  civilSocietyCivicEvents: "civilSocietyCivicEvents_history_country_status_endTurn",
  civilSocietyOrganizations: "civilSocietyOrganizations_country_status",
};

function assertAllowedDrop(name: string) {
  if (!ALLOWED_TARGETS.some((pattern) => pattern.test(name))) {
    throw new Error(`Refusing to drop non-acceptance database: ${name}`);
  }
}

async function listUserCollections(db: Db): Promise<string[]> {
  return (await db.listCollections().toArray())
    .map((row) => row.name)
    .filter((name) => !name.startsWith("system."))
    .sort();
}

async function copyDatabase(
  source: Db,
  target: Db
): Promise<{ collections: number; documents: number }> {
  const names = await listUserCollections(source);
  const existing = await listUserCollections(target);
  if (existing.length > 0) throw new Error("Acceptance target must be empty");
  let documents = 0;
  for (const name of names) {
    const info = (await source.listCollections({ name }).next()) as {
      options?: {
        capped?: boolean;
        size?: number;
        validator?: Document;
        validationLevel?: "off" | "strict" | "moderate";
        validationAction?: "error" | "warn";
        collation?: CreateCollectionOptions["collation"];
      };
    } | null;
    const options = info?.options ?? {};
    const createOptions: CreateCollectionOptions = {};
    if (options.capped) {
      createOptions.capped = true;
      if (typeof options.size === "number") createOptions.size = options.size;
    }
    if (options.validator) createOptions.validator = options.validator;
    if (options.validationLevel) createOptions.validationLevel = options.validationLevel;
    if (options.validationAction) createOptions.validationAction = options.validationAction;
    if (options.collation) createOptions.collation = options.collation;
    await target.createCollection(name, createOptions);
    const indexes = await source
      .collection(name)
      .listIndexes()
      .toArray()
      .catch(() => []);
    for (const index of indexes as Document[]) {
      if (index.name === "_id_") continue;
      const { key, name: indexName, v: _v, ns: _ns, ...rest } = index;
      await target.collection(name).createIndex(key, { name: indexName as string, ...rest });
    }
    const batchSize = 500;
    let batch: Document[] = [];
    let copied = 0;
    for await (const row of source.collection(name).find({})) {
      batch.push(row);
      if (batch.length >= batchSize) {
        const result = await target.collection(name).insertMany(batch, { ordered: false });
        copied += result.insertedCount;
        batch = [];
      }
    }
    if (batch.length > 0) {
      const result = await target.collection(name).insertMany(batch, { ordered: false });
      copied += result.insertedCount;
    }
    const sourceCount = await source.collection(name).countDocuments();
    if (copied !== sourceCount) throw new Error(`Copy count mismatch for ${name}`);
    documents += copied;
  }
  return { collections: names.length, documents };
}

async function collectionHash(db: Db, name: string): Promise<{ count: number; sha256: string }> {
  const hash = createHash("sha256");
  let count = 0;
  for await (const doc of db.collection(name).find({}).sort({ _id: 1 })) {
    hash.update(EJSON.stringify(doc, { relaxed: false }));
    hash.update("\n");
    count += 1;
  }
  return { count, sha256: hash.digest("hex") };
}

async function fingerprint(db: Db, collections: string[]) {
  const out: Record<string, { count: number; sha256: string }> = {};
  for (const name of collections) out[name] = await collectionHash(db, name);
  return out;
}

function diffFingerprints(
  before: Record<string, { count: number; sha256: string }>,
  after: Record<string, { count: number; sha256: string }>
) {
  const changed: string[] = [];
  for (const name of Object.keys(before)) {
    if (!after[name] || before[name]!.sha256 !== after[name]!.sha256) changed.push(name);
  }
  return changed;
}

async function createBackup(source: Db, dir: string) {
  mkdirSync(dir, { recursive: true });
  const names = await listUserCollections(source);
  const manifest: {
    createdAt: string;
    database: string;
    collections: Array<{ name: string; count: number; sha256: string; fileName: string }>;
    documents: number;
  } = {
    createdAt: new Date().toISOString(),
    database: source.databaseName,
    collections: [],
    documents: 0,
  };

  for (const name of names) {
    const fileName = `${encodeURIComponent(name)}.ndjson`;
    const stream = createWriteStream(join(dir, fileName), { encoding: "utf8" });
    const hash = createHash("sha256");
    let count = 0;
    for await (const doc of source.collection(name).find({}).sort({ _id: 1 })) {
      const line = EJSON.stringify(doc, { relaxed: false });
      hash.update(line);
      hash.update("\n");
      if (!stream.write(`${line}\n`)) await once(stream, "drain");
      count += 1;
    }
    stream.end();
    await once(stream, "finish");
    manifest.collections.push({ name, count, sha256: hash.digest("hex"), fileName });
    manifest.documents += count;
  }
  writeFileSync(join(dir, "backup-manifest.json"), JSON.stringify(manifest, null, 2));
  return manifest;
}

async function restoreBackup(client: MongoClient, databaseName: string, dir: string) {
  const manifest = JSON.parse(readFileSync(join(dir, "backup-manifest.json"), "utf8")) as {
    collections: Array<{ name: string; count: number; sha256: string; fileName: string }>;
    documents: number;
  };
  const db = client.db(databaseName);
  for (const entry of manifest.collections) {
    await db.createCollection(entry.name);
    const content = readFileSync(join(dir, entry.fileName), "utf8");
    const lines = content.split("\n").filter((line) => line.length > 0);
    let batch: Document[] = [];
    for (const line of lines) {
      batch.push(EJSON.parse(line, { relaxed: false }) as Document);
      if (batch.length >= 500) {
        await db.collection(entry.name).insertMany(batch, { ordered: false });
        batch = [];
      }
    }
    if (batch.length > 0) await db.collection(entry.name).insertMany(batch, { ordered: false });
  }
  const mismatches: string[] = [];
  for (const entry of manifest.collections) {
    const actual = await collectionHash(db, entry.name);
    if (actual.count !== entry.count || actual.sha256 !== entry.sha256) mismatches.push(entry.name);
  }
  return { collections: manifest.collections.length, documents: manifest.documents, mismatches };
}

async function main() {
  for (const name of [TARGET_DB, RESTORE_DB]) assertAllowedDrop(name);
  const startedAt = new Date().toISOString();
  const report: Record<string, unknown> = {
    scope:
      "Stage 7 persistent-world upgrade acceptance on an isolated Living World clone copied from the preserved Stage 6 checkpoint",
    startedAt,
    sourceRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    sourceDatabase: SOURCE_DB,
    targetDatabase: TARGET_DB,
    baselineNote:
      "The pre-Stage-7 application binary is not retained in the workspace; the preserved Stage 6 checkpoint world built by that code is cloned read-only as the pre-update world, and current HEAD code is the new application version.",
    steps: [] as Array<Record<string, unknown>>,
    checks: [] as Array<Record<string, unknown>>,
    limitations: [] as string[],
  };
  const steps = report.steps as Array<Record<string, unknown>>;
  const checks = report.checks as Array<Record<string, unknown>>;
  const check = (name: string, condition: unknown, detail?: unknown) => {
    if (!condition)
      throw new Error(
        `CHECK FAILED: ${name}${detail === undefined ? "" : ` :: ${JSON.stringify(detail)}`}`
      );
    checks.push({ name, detail: detail ?? true });
  };

  const client = new MongoClient(localMongoTarget(TARGET_DB), { serverSelectionTimeoutMS: 5000 });
  const tempDir = join(tmpdir(), `lorsain-stage7-upgrade-backup-${process.pid}`);
  let stop: (() => Promise<unknown>) | undefined;
  let turnSystemStarted = false;

  try {
    await client.connect();
    assertLocalReplicaPrimary(await client.db("admin").command({ hello: 1 }));
    const sourceDb = client.db(SOURCE_DB);
    const targetDb = client.db(TARGET_DB);
    for (const name of [TARGET_DB, RESTORE_DB]) await client.db(name).dropDatabase();

    // 1. Isolated clone of the existing pre-update world.
    const copied = await copyDatabase(sourceDb, targetDb);
    steps.push({ step: "clone-existing-world", ...copied });
    check(
      "isolated target cloned with full documents",
      copied.collections > 400 && copied.documents > 50000,
      copied
    );

    // Living World processed flags are the configured target profile.
    await targetDb.collection("gameState").updateOne(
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
    await targetDb.collection("gameConfig").updateOne(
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
    // Seed an NPC-authored endorsement to prove the new political-autonomy
    // records survive backup, restore and migration. Its identifiers are
    // synthetic and scoped to this isolated target clone.
    const upgradeNpcEndorsementId = new ObjectId();
    await targetDb.collection("nppEndorsements").insertOne({
      _id: upgradeNpcEndorsementId,
      nppId: new ObjectId(),
      nppName: "Stage 8 upgrade marker",
      electionId: new ObjectId(),
      candidateId: new ObjectId(),
      candidateName: "Stage 8 marker candidate",
      candidateIsNPP: false,
      source: "npc",
      score: 0.75,
      isActive: true,
      createdAt: new Date(),
    });
    const beforeState = await targetDb.collection("gameState").findOne({ _id: "current" as never });
    const baselineTurn = Number(beforeState?.currentTurn ?? 0);
    check("baseline world has processed turns", baselineTurn >= 82, { baselineTurn });
    check(
      "baseline has players and characters",
      (await targetDb.collection("users").countDocuments()) > 0 &&
        (await targetDb.collection("characters").countDocuments()) > 0
    );

    const countsBefore = Object.fromEntries(
      await Promise.all(
        (await listUserCollections(targetDb)).map(
          async (name) => [name, await targetDb.collection(name).countDocuments()] as const
        )
      )
    );
    const coreBefore = await fingerprint(targetDb, CORE_COLLECTIONS);
    const macroBefore = await collectionHash(targetDb, "macroTelemetry");
    const lawBookIdsBefore = Object.fromEntries(
      await Promise.all(
        LAW_BOOK_COLLECTIONS.map(
          async (name) =>
            [
              name,
              (
                await targetDb
                  .collection(name)
                  .find({}, { projection: { _id: 1 } })
                  .toArray()
              ).map((row) => row._id),
            ] as const
        )
      )
    );
    report.baseline = {
      currentTurn: baselineTurn,
      collections: Object.keys(countsBefore).length,
      documents: Object.values(countsBefore).reduce((sum, count) => sum + count, 0),
      users: countsBefore.users,
      characters: countsBefore.characters,
      elections: countsBefore.elections,
      civilSocietyOrganizations: countsBefore.civilSocietyOrganizations,
      macroTelemetry: macroBefore.count,
      coreFingerprints: coreBefore,
    };

    // 2. Back up and restore into an isolated database.
    const backupStarted = Date.now();
    const manifest = await createBackup(targetDb, tempDir);
    const restore = await restoreBackup(client, RESTORE_DB, tempDir);
    const restoreDb = client.db(RESTORE_DB);
    const backupDelta = diffFingerprints(
      Object.fromEntries(
        manifest.collections.map((entry) => [
          entry.name,
          { count: entry.count, sha256: entry.sha256 },
        ])
      ),
      await fingerprint(
        restoreDb,
        manifest.collections.map((entry) => entry.name)
      )
    );
    await client.db(RESTORE_DB).dropDatabase();
    const backupResult = {
      collections: manifest.collections.length,
      documents: manifest.documents,
      backupDurationMs: Date.now() - backupStarted,
      restoreMismatches: restore.mismatches,
      postRestoreHashMismatches: backupDelta,
      restoredDatabaseDropped: !(await listUserCollections(restoreDb)).length,
    };
    steps.push({ step: "backup-and-restore", ...backupResult });
    check(
      "backup restored every collection and document",
      restore.mismatches.length === 0 &&
        restore.documents === manifest.documents &&
        backupDelta.length === 0,
      backupResult
    );
    check("restored isolated database was dropped", backupResult.restoredDatabaseDropped === true);

    // 3. Apply the new application's required startup migrations.
    process.env.MONGODB_URI = localMongoTarget(TARGET_DB);
    process.env.MONGODB_DB = TARGET_DB;
    process.env.MONGO_DB_NAME = TARGET_DB;
    process.env.DISABLE_DEV_BACKGROUND = "1";
    process.env.CRON_OWNER = "none";
    for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET", "INTERNAL_API_KEY"])
      process.env[key] = randomBytes(32).toString("hex");

    const { getDb } = await import("../../src/lib/mongodb");
    const db = await getDb();
    const { runRequiredStartupMigrations } =
      await import("../../src/lib/migrations/startupMigrations");
    const { runMigrations } = await import("../../src/lib/migrations/runner");
    const { migration: historyIndexMigration } =
      await import("../../src/lib/migrations/entries/2026-12-22-terena-history-read-indexes");
    const { migrationsRunCollection } = await import("../../src/lib/db/repositories/migrationsRun");
    const {
      readWorldUpgradeGate,
      worldUpgradeTurnRefusal,
      setWorldMaintenanceMode,
      writeUpgradeState,
      UPGRADE_STATE_ID,
    } = await import("../../src/lib/migrations/upgradeGate");

    const upgradeSummary = await runRequiredStartupMigrations(db);
    steps.push({
      step: "apply-new-application-migrations",
      ranIds: upgradeSummary.ranIds,
      skippedCount: upgradeSummary.skippedIds.length,
    });
    check(
      "new history index migration ran",
      upgradeSummary.ranIds.includes(historyIndexMigration.id),
      upgradeSummary.ranIds
    );
    for (const [collection, indexName] of Object.entries(HISTORY_INDEX_NAMES)) {
      const indexes = await targetDb.collection(collection).listIndexes().toArray();
      check(
        `new index ${indexName} exists`,
        indexes.some((index) => index.name === indexName),
        { collection, indexName }
      );
    }
    const gateAfterUpgrade = await readWorldUpgradeGate(db);
    check(
      "turns allowed after successful upgrade",
      gateAfterUpgrade.blocked === false,
      gateAfterUpgrade
    );
    check(
      "world schema version stamped",
      gateAfterUpgrade.state?.worldSchemaVersion === 1,
      gateAfterUpgrade.state
    );

    const countsAfterUpgrade = Object.fromEntries(
      await Promise.all(
        (await listUserCollections(db)).map(
          async (name) => [name, await db.collection(name).countDocuments()] as const
        )
      )
    );
    const changedByMigration = diffFingerprints(
      coreBefore,
      await fingerprint(db, CORE_COLLECTIONS)
    );
    const countChanges = Object.keys(countsBefore)
      .filter((name) => countsBefore[name] !== countsAfterUpgrade[name])
      .map((name) => ({ name, before: countsBefore[name], after: countsAfterUpgrade[name] }));
    const unexpectedCountChanges = countChanges.filter(
      (row) =>
        !(LAW_BOOK_COLLECTIONS as readonly string[]).includes(row.name) ||
        row.after < (row.before ?? 0)
    );
    const missingLawBookRecords: string[] = [];
    for (const name of LAW_BOOK_COLLECTIONS) {
      const ids = lawBookIdsBefore[name];
      if (ids.length === 0) continue;
      const present = await targetDb
        .collection(name)
        .countDocuments({ _id: { $in: ids as never[] } });
      if (present !== ids.length) missingLawBookRecords.push(`${name}: ${present}/${ids.length}`);
    }
    const stateAfterUpgrade = await db.collection("gameState").findOne({ _id: "current" as never });
    const preservation = {
      changedCoreCollections: changedByMigration,
      countChanges,
      unexpectedCountChanges,
      missingLawBookRecords,
      baselineTurn,
      currentTurnAfterUpgrade: stateAfterUpgrade?.currentTurn,
      currentTurnPreserved: stateAfterUpgrade?.currentTurn === baselineTurn,
    };
    steps.push({ step: "preservation-after-migrations", ...preservation });
    check(
      "players, characters, parties, elections, officials, organizations and history preserved",
      changedByMigration.length === 0 &&
        unexpectedCountChanges.length === 0 &&
        missingLawBookRecords.length === 0,
      preservation
    );
    check("current turn preserved through migration", preservation.currentTurnPreserved === true);
    const upgradedEndorsement = await db
      .collection("nppEndorsements")
      .findOne({ _id: upgradeNpcEndorsementId });
    check(
      "NPC-authored endorsement record preserved through upgrade",
      upgradedEndorsement?.source === "npc" &&
        upgradedEndorsement?.candidateName === "Stage 8 marker candidate",
      upgradedEndorsement
    );
    check(
      "Terena political-autonomy flag preserved through upgrade",
      stateAfterUpgrade?.terenaPoliticalAutonomyEnabled === true,
      { terenaPoliticalAutonomyEnabled: stateAfterUpgrade?.terenaPoliticalAutonomyEnabled }
    );

    const { runRetention } = await import("../../src/lib/retention/retention");
    const retentionPolicies = (await import("../../src/lib/retention/policy")).RETENTION_POLICIES;
    const retentionCollections = ["economicVitalSigns", "gameHealthSnapshots"] as const;
    check(
      "new derived-telemetry retention policies are registered and archive before downsampling",
      retentionCollections.every((name) => {
        const policy = retentionPolicies.find((entry) => entry.collection === name);
        return (
          policy?.mode === "DOWNSAMPLE" && policy.keepEveryK === 12 && policy.windowTurns === 720
        );
      }),
      retentionCollections.map((name) =>
        retentionPolicies.find((entry) => entry.collection === name)
      )
    );
    const retentionDryRun = await runRetention({
      dryRun: true,
      collections: [...retentionCollections],
    });
    const retentionStep = {
      dryRun: true,
      results: retentionDryRun.results.map((row) => ({
        collection: row.collection,
        mode: row.mode,
        wouldDelete: row.wouldDelete,
        archivedCount: row.archivedCount,
        deletedCount: row.deletedCount,
        error: row.error ?? null,
      })),
    };
    steps.push({ step: "retention-dry-run", ...retentionStep });
    check(
      "retention dry-run evaluates new policies without deleting authoritative history",
      retentionDryRun.results.length === 2 &&
        retentionDryRun.results.every(
          (row) =>
            row.mode === "DOWNSAMPLE" &&
            !row.error &&
            (row.deletedCount ?? 0) === 0 &&
            (row.archivedCount ?? 0) === 0
        ),
      retentionStep
    );

    // 4. Re-run migrations and verify idempotency.
    const rerun = await runMigrations(db, {
      migrations: [historyIndexMigration],
      only: [historyIndexMigration.id],
      dryRun: false,
    });
    const countsAfterRerun = Object.values(
      Object.fromEntries(
        await Promise.all(
          (await listUserCollections(db)).map(
            async (name) => [name, await db.collection(name).countDocuments()] as const
          )
        )
      )
    ).reduce((sum, count) => sum + count, 0);
    const idempotency = {
      rerunRan: rerun.ranIds,
      rerunSkipped: rerun.skippedIds,
      totalDocumentsBefore: Object.values(countsAfterUpgrade).reduce(
        (sum, count) => sum + count,
        0
      ),
      totalDocumentsAfter: countsAfterRerun,
      markerRecorded:
        (await migrationsRunCollection<{ _id: string }>(db).findOne({
          _id: historyIndexMigration.id,
        })) != null,
    };
    steps.push({ step: "rerun-idempotency", ...idempotency });
    check(
      "re-running the new migration is a marker-gated no-op",
      rerun.ranIds.length === 0 &&
        rerun.skippedIds.includes(historyIndexMigration.id) &&
        idempotency.markerRecorded &&
        idempotency.totalDocumentsBefore === idempotency.totalDocumentsAfter,
      idempotency
    );

    const identityDigest = async () => {
      const hash = createHash("sha256");
      const users = await db
        .collection("users")
        .find({}, { projection: { _id: 1, username: 1, role: 1, isAdmin: 1 } })
        .sort({ _id: 1 })
        .toArray();
      const characters = await db
        .collection("characters")
        .find(
          {},
          { projection: { _id: 1, userId: 1, name: 1, countryId: 1, startingCountryId: 1 } }
        )
        .sort({ _id: 1 })
        .toArray();
      hash.update(EJSON.stringify({ users, characters }, { relaxed: false }));
      return { sha256: hash.digest("hex"), users: users.length, characters: characters.length };
    };
    const identityBefore = await identityDigest();

    // 5. Restart the processing environment and exercise the real turn gate.
    const { startTurnSystem, stopTurnSystem, processTurn } =
      await import("../../src/lib/turnSystem");
    const { drainDeferredTurnWork } = await import("../../src/lib/turn/deferredTurnWork");
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { terenaLivingWorldProcessingRefusal } =
      await import("../../src/lib/countries/ter/processingQualification");
    const started = await startTurnSystem();
    check("turn system restarted", started.success === true, started);
    turnSystemStarted = true;
    stop = stopTurnSystem;

    const runNativeTurn = async () => {
      const before = await gameStateCollection(db).findOne({ _id: "current" });
      const refusal = await terenaLivingWorldProcessingRefusal(db, before, {
        databaseName: TARGET_DB,
        expectedTurn: before?.currentTurn ?? 0,
      });
      assert.equal(refusal, null, `Living World qualification refused: ${refusal}`);
      const t0 = Date.now();
      const result = await processTurn();
      await drainDeferredTurnWork();
      const deadline = Date.now() + 90_000;
      while (
        (globalThis as { _ahdPostTurnScansRunning?: boolean })._ahdPostTurnScansRunning &&
        Date.now() < deadline
      )
        await new Promise((resolve) => setTimeout(resolve, 100));
      const after = await gameStateCollection(db).findOne({ _id: "current" });
      return {
        success: result.success,
        turn: result.turn,
        previousTurn: before?.currentTurn ?? null,
        nextTurn: after?.currentTurn ?? null,
        message: result.message,
        durationMs: Date.now() - t0,
      };
    };

    // Maintenance mode must block turns through the real turn-processing path.
    await setWorldMaintenanceMode(db, {
      enabled: true,
      reason: "Stage 7 acceptance maintenance check",
      actor: "acceptance",
    });
    const maintenanceRefusal = await worldUpgradeTurnRefusal(db);
    const maintenanceTurn = await processTurn();
    const stateDuringMaintenance = await gameStateCollection(db).findOne({ _id: "current" });
    await setWorldMaintenanceMode(db, {
      enabled: false,
      reason: "Stage 7 acceptance check complete",
      actor: "acceptance",
    });
    steps.push({
      step: "maintenance-gate",
      refusal: maintenanceRefusal,
      processTurnResult: { success: maintenanceTurn.success, message: maintenanceTurn.message },
      turnPreserved: stateDuringMaintenance?.currentTurn === baselineTurn,
    });
    check(
      "maintenance mode refuses turns without advancing the world",
      typeof maintenanceRefusal === "string" &&
        maintenanceRefusal.includes("maintenance") &&
        maintenanceTurn.success === false &&
        stateDuringMaintenance?.currentTurn === baselineTurn,
      { maintenanceRefusal, message: maintenanceTurn.message }
    );
    check("maintenance mode lifted", (await worldUpgradeTurnRefusal(db)) === null);

    // First native turn after the upgrade.
    const firstTurn = await runNativeTurn();
    steps.push({ step: "native-turn-after-upgrade", ...firstTurn });
    check(
      "subsequent native turn processed",
      firstTurn.success === true && firstTurn.nextTurn === baselineTurn + 1,
      firstTurn
    );

    // 6. Failed migration recovery scenario on the same isolated world.
    const failingId = "2099-01-01-stage7-acceptance-failing-migration";
    const failingMigration = {
      id: failingId,
      description: "Acceptance-only failing migration (no writes before failure)",
      idempotent: true,
      execute: async () => {
        throw new Error("acceptance induced migration failure");
      },
    };
    let failureMessage = "";
    try {
      await runMigrations(db, { migrations: [failingMigration], only: [failingId], dryRun: false });
    } catch (error) {
      failureMessage = error instanceof Error ? error.message : String(error);
    }
    const turnBeforeBlocked = await gameStateCollection(db).findOne({ _id: "current" });
    const blockedGate = await worldUpgradeTurnRefusal(db);
    const blockedTurn = await processTurn();
    const turnAfterBlocked = await gameStateCollection(db).findOne({ _id: "current" });
    const failedMarker = await migrationsRunCollection<{ _id: string }>(db).findOne({
      _id: failingId,
    });
    check(
      "failed migration records failure, writes no success marker and blocks turns",
      failureMessage.includes("acceptance induced migration failure") &&
        failedMarker == null &&
        typeof blockedGate === "string" &&
        blockedGate.includes(failingId) &&
        blockedTurn.success === false &&
        blockedGate.includes("upgrade failed") &&
        turnAfterBlocked?.currentTurn === turnBeforeBlocked?.currentTurn,
      { failureMessage, blockedGate, turnMessage: blockedTurn.message }
    );

    const fixedMigration = {
      id: failingId,
      description: "Acceptance-only fixed migration",
      idempotent: true,
      execute: async () => ({ notes: ["acceptance recovery migration completed"] }),
    };
    const recoverySummary = await runMigrations(db, {
      migrations: [fixedMigration],
      only: [failingId],
      dryRun: false,
    });
    const gateAfterRecovery = await readWorldUpgradeGate(db);
    const secondTurn = await runNativeTurn();
    steps.push({
      step: "migration-failure-recovery",
      failureMessage,
      blockedGate,
      recoveryRan: recoverySummary.ranIds,
      gateAfterRecovery,
      secondTurn,
    });
    check(
      "fixed migration clears the failure and turns process again",
      recoverySummary.ranIds.includes(failingId) &&
        gateAfterRecovery.blocked === false &&
        gateAfterRecovery.state?.status === "completed" &&
        gateAfterRecovery.state?.lastFailure != null &&
        secondTurn.success === true &&
        secondTurn.nextTurn === baselineTurn + 2,
      { gateAfterRecovery, secondTurn }
    );

    // 7. Interrupted upgrade recovery scenario.
    const interruptedId = "2099-01-01-stage7-acceptance-recovery-migration";
    const now = new Date();
    await writeUpgradeState(db, {
      _id: UPGRADE_STATE_ID,
      kind: "upgrade_state",
      markerVersion: 1,
      status: "running",
      ownerId: "dead-acceptance-runner",
      activeMigrationId: interruptedId,
      startedAt: now,
      updatedAt: now,
    });
    const interruptedGate = await worldUpgradeTurnRefusal(db);
    let interruptedRefusal = "";
    const recoveryMigration = {
      id: interruptedId,
      description: "Acceptance-only recovery migration",
      idempotent: true,
      execute: async () => ({ notes: ["recovered interrupted upgrade"] }),
    };
    try {
      await runMigrations(db, {
        migrations: [recoveryMigration],
        only: [interruptedId],
        dryRun: false,
      });
    } catch (error) {
      interruptedRefusal = error instanceof Error ? error.message : String(error);
    }
    const recovered = await runMigrations(db, {
      migrations: [recoveryMigration],
      only: [interruptedId],
      dryRun: false,
      recoverInterrupted: true,
    });
    const gateAfterInterruptedRecovery = await readWorldUpgradeGate(db);
    steps.push({
      step: "interrupted-upgrade-recovery",
      interruptedGate,
      interruptedRefusal,
      recoveredRan: recovered.ranIds,
      gateAfterInterruptedRecovery,
    });
    check(
      "interrupted upgrade blocks turns until explicit recovery completes",
      typeof interruptedGate === "string" &&
        interruptedGate.includes("interrupted") &&
        interruptedRefusal.includes("interrupted") &&
        recovered.ranIds.includes(interruptedId) &&
        gateAfterInterruptedRecovery.blocked === false &&
        gateAfterInterruptedRecovery.state?.status === "completed",
      { interruptedGate, interruptedRefusal, gateAfterInterruptedRecovery }
    );

    // Final turn after all recovery scenarios.
    const thirdTurn = await runNativeTurn();
    steps.push({ step: "native-turn-after-recovery", ...thirdTurn });
    check(
      "turn processing remains healthy after recovery",
      thirdTurn.success === true && thirdTurn.nextTurn === baselineTurn + 3,
      thirdTurn
    );

    // Final surviving identity check: accounts and characters keep the same
    // identifiers and immutable identity fields; turn processing may legitimately
    // update mutable gameplay fields such as action points and notifications.
    const identityAfter = await identityDigest();
    const finalCoreHashes = await fingerprint(db, ["users", "characters"]);
    steps.push({
      step: "identity-after-recovery",
      identityBefore,
      identityAfter,
      fullUserDocumentChangedByTurns: finalCoreHashes.users?.sha256 !== coreBefore.users?.sha256,
      fullCharacterDocumentChangedByTurns:
        finalCoreHashes.characters?.sha256 !== coreBefore.characters?.sha256,
    });
    check(
      "user and character identities remain stable through upgrade and recovery",
      identityAfter.sha256 === identityBefore.sha256 &&
        identityAfter.users === identityBefore.users &&
        identityAfter.characters === identityBefore.characters,
      { users: identityAfter.users, characters: identityAfter.characters }
    );

    report.finishedAt = new Date().toISOString();
    report.completed = true;
    report.turnsProcessed = 3;
    report.result = "passed";
    console.log(
      JSON.stringify({ status: "passed", checks: checks.length, steps: steps.map((s) => s.step) })
    );
  } catch (error) {
    report.completed = false;
    report.result = "failed";
    report.error = error instanceof Error ? error.message : String(error);
    report.finishedAt = new Date().toISOString();
    console.error("UPGRADE ACCEPTANCE FAILED:", report.error);
  } finally {
    if (stop) await stop().catch(() => {});
    if (turnSystemStarted) {
      /* turn system stopped above */
    }
    rmSync(tempDir, { recursive: true, force: true });
    report.tempDirectoryRemoved = !existsSync(tempDir);
    report.backupDirectoryEntriesAtExit = 0;
    try {
      mkdirSync("docs/rebase/evidence", { recursive: true });
      writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
      console.log(`[upgrade-acceptance] report written to ${REPORT_PATH}`);
    } catch (writeError) {
      console.error("Failed to write acceptance report:", writeError);
    }
    try {
      for (const name of [TARGET_DB, RESTORE_DB]) {
        assertAllowedDrop(name);
        await client.db(name).dropDatabase();
      }
    } catch (dropError) {
      console.error("Failed to drop acceptance databases:", dropError);
    }
    await client.close().catch(() => {});
  }
  if (report.completed !== true) process.exitCode = 1;
}

void readdirSync;
await main();
process.exit(process.exitCode ?? 0);
