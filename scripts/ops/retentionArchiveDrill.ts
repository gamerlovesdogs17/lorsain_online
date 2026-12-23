/**
 * Isolated Stage 8 retention archive/restore drill.
 *
 * Runs only against a disposable loopback database named
 * lorsain-2-test-retention-drill-<suffix> and an archive directory in the
 * system temp directory. It never reads production credentials, never connects
 * to a preserved world, verifies every archive part before deleting source
 * rows, restores into a second disposable database, compares canonical
 * Extended JSON digests, and measures real collection storage before/after.
 *
 * Usage:
 *   npx tsx scripts/ops/retentionArchiveDrill.ts
 *   npx tsx scripts/ops/retentionArchiveDrill.ts --keep --report=.cache/retention-drill.json
 */
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Decimal128, MongoClient, ObjectId, type Db, type Document } from "mongodb";
import { archivedDeletionFilter } from "../../src/lib/retention/rules/archivedDeletionFilter";
import {
  assertDrillDatabaseName,
  assertIsolatedDrillTarget,
  canonicalDigest,
  verifyLocalArchive,
  writeLocalArchive,
  type LocalArchiveManifest,
} from "./retentionArchiveDrillLib";

const DEFAULT_URI = "mongodb://127.0.0.1:27018/?replicaSet=rs0";
const TURNS_PER_YEAR = 48;
const CUTOFF = 2000 - 720;
const WRITE_BATCH = 400;

interface CollectionStats {
  count: number;
  sizeBytes: number;
  storageBytes: number;
  indexBytes: number;
}

interface CollectionMeasurement {
  collection: string;
  policy: "ARCHIVE_DELETE" | "DOWNSAMPLE";
  seeded: number;
  archived: number;
  deleted: number;
  keptAfter: number;
  before: CollectionStats;
  after: CollectionStats;
  compacted: boolean;
}

interface DrillReport {
  startedAt: string;
  finishedAt: string;
  sourceDatabase: string;
  restoreDatabase: string;
  archiveDirectory: string;
  cutoffTurn: number;
  currentTurn: number;
  beforeDatabase: { dataSize: number; storageSize: number; indexSize: number };
  afterDatabase: { dataSize: number; storageSize: number; indexSize: number };
  archive: {
    parts: number;
    compressedBytes: number;
    uncompressedBytes: number;
    compressionRatio: number;
  };
  collections: CollectionMeasurement[];
  restore: {
    collections: string[];
    restoredDocuments: number;
    digestMatched: boolean;
    restoredIntoIsolatedDatabase: boolean;
  };
  safety: { loopbackOnly: boolean; disposableDatabasesDropped: boolean };
}

function argValue(args: string[], prefix: string): string | undefined {
  return args.find((value) => value.startsWith(prefix))?.slice(prefix.length);
}

function syntheticFinancialTx(turn: number, index: number): Document {
  const categories = ["tax", "spending", "transfer", "bond", "fee", "subsidy"];
  return {
    _id: new ObjectId(),
    turn,
    type: categories[(turn + index) % categories.length],
    amount: new Decimal128((((turn * 37 + index * 11) % 90_000) + 500).toFixed(2)),
    currencyCode: "TRN",
    fromAccount: `acct:${(turn * 13 + index) % 97}`,
    toAccount: `acct:${(turn * 17 + index) % 89}`,
    memo: `Turn ${turn} settlement ${index} for synthetic retention archive drill`,
    createdAt: new Date(Date.UTC(2028, 0, 1) + (turn * 60 + index) * 60_000),
    metadata: { source: "retention-drill", reconciled: true, sequence: turn * 10 + index },
  };
}

function economicVitalPayload(turn: number): string {
  const districts = Array.from({ length: 16 }, (_, index) => ({
    district: `P${String(index + 1).padStart(2, "0")}`,
    gdpNominalMillions: 120_000 + ((turn * 733 + index * 191) % 45_000),
    unemploymentRate: Number((0.04 + ((turn + index * 3) % 35) / 1000).toFixed(4)),
    inflationRate: Number((0.021 + ((turn * 3 + index) % 17) / 10000).toFixed(4)),
    householdIncomeIndex: Number((100 + ((turn * 7 + index) % 29) / 10).toFixed(2)),
    tradeBalanceMillions: ((turn * 13 + index * 29) % 4000) - 1500,
    confidence: Number((0.48 + ((turn + index * 11) % 29) / 100).toFixed(2)),
  }));
  return JSON.stringify({ districts, sectors: Array.from({ length: 8 }, (_, i) => i) });
}

function syntheticVitalSigns(turn: number): Document {
  return {
    _id: `vital:${turn}` as never,
    turn,
    createdAt: new Date(Date.UTC(2028, 0, 1) + turn * 60 * 60_000),
    payload: economicVitalPayload(turn),
  };
}

async function collectionStats(db: Db, collection: string): Promise<CollectionStats> {
  const stats = await db.command({ collStats: collection });
  return {
    count: Number(stats.count ?? 0),
    sizeBytes: Number(stats.size ?? 0),
    storageBytes: Number(stats.storageSize ?? 0),
    indexBytes: Number(stats.totalIndexSize ?? 0),
  };
}

async function databaseStats(db: Db) {
  const stats = await db.stats();
  return {
    dataSize: Number(stats.dataSize ?? 0),
    storageSize: Number(stats.storageSize ?? 0),
    indexSize: Number(stats.indexSize ?? 0),
  };
}

async function insertBatched(db: Db, collection: string, docs: Document[]): Promise<void> {
  for (let offset = 0; offset < docs.length; offset += WRITE_BATCH) {
    await db.collection(collection).insertMany(docs.slice(offset, offset + WRITE_BATCH), {
      ordered: false,
    });
  }
}

async function measureCollection(
  db: Db,
  collection: string,
  policy: CollectionMeasurement["policy"],
  selection: { archived: Document[]; deleted: Document[]; seeded: number },
  manifest: LocalArchiveManifest
): Promise<CollectionMeasurement> {
  const before = await collectionStats(db, collection);
  const sourceIds = new Set(selection.archived.map((doc) => String(doc._id)));
  if (sourceIds.size !== manifest.documents) {
    throw new Error(`${collection}: archive count does not match selected source rows`);
  }
  const restored = verifyLocalArchive(manifest);
  if (canonicalDigest(restored) !== canonicalDigest(selection.archived)) {
    throw new Error(`${collection}: archived data differs from selected source rows`);
  }
  for (let offset = 0; offset < selection.deleted.length; offset += 100) {
    const batch = selection.deleted.slice(offset, offset + 100);
    await db
      .collection(collection)
      .deleteMany(archivedDeletionFilter({ _id: { $in: batch.map((doc) => doc._id) } }, batch));
  }
  const remaining = await db.collection(collection).countDocuments({});
  const expectedRemaining = selection.seeded - selection.deleted.length;
  if (remaining !== expectedRemaining) {
    throw new Error(
      `${collection}: unexpected live count ${remaining} (expected ${expectedRemaining})`
    );
  }
  let compacted = false;
  try {
    await db.command({ compact: collection });
    compacted = true;
  } catch {
    /* Compact is unavailable on some server tiers; size reduction is still measured logically. */
  }
  const after = await collectionStats(db, collection);
  return {
    collection,
    policy,
    seeded: selection.seeded,
    archived: manifest.documents,
    deleted: selection.deleted.length,
    keptAfter: remaining,
    before,
    after,
    compacted,
  };
}

async function restoreArchive(
  restoreDb: Db,
  collection: string,
  manifest: LocalArchiveManifest,
  sourceArchivedDigest: string
): Promise<number> {
  const docs = verifyLocalArchive(manifest);
  await insertBatched(restoreDb, collection, docs);
  const restored = await restoreDb.collection(collection).find({}).toArray();
  if (restored.length !== manifest.documents) {
    throw new Error(`${collection}: restored count mismatch`);
  }
  const restoredDigest = canonicalDigest(restored);
  if (restoredDigest !== sourceArchivedDigest) {
    throw new Error(`${collection}: restored digest differs from archived source`);
  }
  if (canonicalDigest(docs) !== restoredDigest) {
    throw new Error(`${collection}: restored digest differs from decoded archive`);
  }
  return restored.length;
}

function directoryBytes(path: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  for (const name of readdirSync(path)) {
    const target = join(path, name);
    const info = statSync(target);
    if (info.isDirectory()) {
      const nested = directoryBytes(target);
      files += nested.files;
      bytes += nested.bytes;
    } else {
      files += 1;
      bytes += info.size;
    }
  }
  return { files, bytes };
}

async function main() {
  const args = process.argv.slice(2);
  const uri = argValue(args, "--uri=") ?? DEFAULT_URI;
  const keep = args.includes("--keep");
  const reportPath = argValue(args, "--report=");
  const explicitArchiveDir = argValue(args, "--archive-dir=");
  const target = assertIsolatedDrillTarget(uri);
  const startedAt = new Date().toISOString();
  const suffix = `${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
  const sourceDatabase = `lorsain-2-test-retention-drill-${suffix}`;
  const restoreDatabase = `${sourceDatabase}-restore`;
  assertDrillDatabaseName(sourceDatabase);
  assertDrillDatabaseName(restoreDatabase);
  if (explicitArchiveDir) {
    const resolved = resolve(explicitArchiveDir);
    const repoRoot = resolve(process.cwd());
    if (
      resolved === repoRoot ||
      resolved.startsWith(repoRoot + "\\") ||
      resolved.startsWith(repoRoot + "/")
    ) {
      throw new Error("Archive directory must be outside the repository");
    }
  }
  const archiveDir = explicitArchiveDir
    ? resolve(explicitArchiveDir)
    : mkdtempSync(join(tmpdir(), "lorsain-retention-drill-"));
  const stamp = `drill-${suffix}`;
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  let dropped = false;
  try {
    await client.connect();
    const hello = await client.db("admin").command({ hello: 1 });
    if (!hello.isWritablePrimary) {
      throw new Error("Retention drill requires a writable replica-set primary for transactions");
    }
    const db = client.db(sourceDatabase);
    const restoreDb = client.db(restoreDatabase);
    const existing = await db.listCollections().toArray();
    if (existing.length > 0) throw new Error("Disposable drill database unexpectedly exists");

    // ── Seed deterministic old + live rows for two policies ───────────────
    const financialDocs: Document[] = [];
    for (let turn = CUTOFF - 599; turn <= 2000; turn += 1) {
      for (let index = 0; index < 2; index += 1) {
        financialDocs.push(syntheticFinancialTx(turn, index));
      }
    }
    await insertBatched(db, "financialTxLog", financialDocs);
    await db.collection("financialTxLog").createIndex({ turn: 1 });

    const vitalDocs: Document[] = [];
    for (let turn = CUTOFF - 599; turn <= 2000; turn += 1) {
      vitalDocs.push(syntheticVitalSigns(turn));
    }
    await insertBatched(db, "economicVitalSigns", vitalDocs);
    await db.collection("economicVitalSigns").createIndex({ turn: 1 });

    const beforeDatabase = await databaseStats(db);

    // ── financialTxLog: ARCHIVE_DELETE at cutoff 1280 ─────────────────────
    const financialArchived = await db
      .collection("financialTxLog")
      .find({ turn: { $lt: CUTOFF } })
      .sort({ _id: 1 })
      .toArray();
    const financialManifest = writeLocalArchive({
      archiveDir,
      database: sourceDatabase,
      collection: "financialTxLog",
      cutoff: CUTOFF,
      stamp,
      documents: financialArchived,
    });
    const financialMeasurement = await measureCollection(
      db,
      "financialTxLog",
      "ARCHIVE_DELETE",
      {
        archived: financialArchived,
        deleted: financialArchived,
        seeded: financialDocs.length,
      },
      financialManifest
    );

    // ── economicVitalSigns: DOWNSAMPLE 1-in-12 at cutoff 1280 ─────────────
    const vitalArchived = await db
      .collection("economicVitalSigns")
      .find({ turn: { $lt: CUTOFF } })
      .sort({ _id: 1 })
      .toArray();
    const keepTurnMod = CUTOFF % 12;
    const vitalDeleted = vitalArchived.filter((doc) => Number(doc.turn) % 12 !== keepTurnMod);
    const vitalManifest = writeLocalArchive({
      archiveDir,
      database: sourceDatabase,
      collection: "economicVitalSigns",
      cutoff: CUTOFF,
      stamp,
      documents: vitalArchived,
    });
    const vitalMeasurement = await measureCollection(
      db,
      "economicVitalSigns",
      "DOWNSAMPLE",
      { archived: vitalArchived, deleted: vitalDeleted, seeded: vitalDocs.length },
      vitalManifest
    );

    const afterDatabase = await databaseStats(db);

    // ── Restore both collections into a separate disposable database ──────
    const restoredFinancial = await restoreArchive(
      restoreDb,
      "financialTxLog",
      financialManifest,
      canonicalDigest(financialArchived)
    );
    const restoredVitals = await restoreArchive(
      restoreDb,
      "economicVitalSigns",
      vitalManifest,
      canonicalDigest(vitalArchived)
    );
    const restoredFinancialDigest = canonicalDigest(
      await restoreDb.collection("financialTxLog").find({}).toArray()
    );
    const restoredVitalDigest = canonicalDigest(
      await restoreDb.collection("economicVitalSigns").find({}).toArray()
    );
    const archiveFiles = directoryBytes(archiveDir);
    const compressedBytes = financialManifest.compressedBytes + vitalManifest.compressedBytes;
    const uncompressedBytes = financialManifest.uncompressedBytes + vitalManifest.uncompressedBytes;
    const manifestCount = financialManifest.parts.length + vitalManifest.parts.length;
    if (archiveFiles.files !== manifestCount || archiveFiles.bytes !== compressedBytes) {
      throw new Error("Archive directory contents do not match manifests");
    }

    const report: DrillReport = {
      startedAt,
      finishedAt: new Date().toISOString(),
      sourceDatabase,
      restoreDatabase,
      archiveDirectory: archiveDir,
      cutoffTurn: CUTOFF,
      currentTurn: 2000,
      beforeDatabase,
      afterDatabase,
      archive: {
        parts: manifestCount,
        compressedBytes,
        uncompressedBytes,
        compressionRatio: Number((uncompressedBytes / compressedBytes).toFixed(2)),
      },
      collections: [financialMeasurement, vitalMeasurement],
      restore: {
        collections: ["financialTxLog", "economicVitalSigns"],
        restoredDocuments: restoredFinancial + restoredVitals,
        digestMatched:
          restoredFinancialDigest === canonicalDigest(financialArchived) &&
          restoredVitalDigest === canonicalDigest(vitalArchived),
        restoredIntoIsolatedDatabase: restoreDb.databaseName !== db.databaseName,
      },
      safety: { loopbackOnly: true, disposableDatabasesDropped: false },
    };
    if (!keep) {
      await db.dropDatabase();
      await restoreDb.dropDatabase();
      rmSync(archiveDir, { recursive: true, force: true });
      report.safety.disposableDatabasesDropped = true;
      dropped = true;
      report.archiveDirectory = "(removed temp directory)";
    }
    if (reportPath) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
    }
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (!keep && !dropped) {
      try {
        await client.db(sourceDatabase).dropDatabase();
        await client.db(restoreDatabase).dropDatabase();
        rmSync(archiveDir, { recursive: true, force: true });
      } catch {
        /* Best-effort cleanup of disposable drill artifacts. */
      }
    }
    await client.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
