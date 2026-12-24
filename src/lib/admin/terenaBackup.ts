/**
 * Verified pre-reset backup for the native Terena world.
 *
 * Collections are written as line-delimited canonical Extended JSON. The
 * manifest records per-file SHA-256 digests and document counts, and every
 * reset re-opens and re-hashes the backup before any teardown starts.
 */
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { createInterface } from "node:readline";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { BSON, type Db, type Document } from "mongodb";
import { billsCollection } from "@/lib/db/repositories/bills";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { isWorldCustodyDocument } from "./worldMaintenanceCustody";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { usersCollection } from "@/lib/db/repositories/users";
import { listWorldCollectionNames, rawWorldCollection } from "@/lib/db/repositories/rawCollections";
import { readEnv } from "@/lib/config";

export const TERENA_BACKUP_VERSION = 1;
const BACKUP_ID_PATTERN = /^[A-Za-z0-9._-]+$/;

export interface TerenaWorldFingerprint {
  preset: string | null;
  currentTurn: number | null;
  isActive: boolean;
  updatedAt: string | null;
  characters: number;
  users: number;
  npps: number;
  elections: number;
  bills: number;
}

type TerenaBackupIndex = Record<string, unknown>;

export interface TerenaBackupCollection {
  name: string;
  file: string;
  documents: number;
  bytes: number;
  sha256: string;
  /** Index specifications recorded for restore; absent on backups from older builds. */
  indexes?: TerenaBackupIndex[];
}

export interface TerenaBackupManifest {
  version: typeof TERENA_BACKUP_VERSION;
  backupId: string;
  databaseName: string;
  createdAt: string;
  world: TerenaWorldFingerprint;
  /** SHA-256 over every collection's sorted document stream; detects any later write. */
  worldDigest: string;
  collections: TerenaBackupCollection[];
  totalDocuments: number;
  totalBytes: number;
}

export interface TerenaBackupSummary {
  backupId: string;
  createdAt: string;
  databaseName: string;
  totalDocuments: number;
  totalBytes: number;
  collections: number;
  verified: boolean;
}

export interface TerenaBackupVerification {
  ok: boolean;
  manifest: TerenaBackupManifest | null;
  directory: string;
  failures: string[];
}

export function defaultTerenaBackupRoot(): string {
  const configured = readEnv("TERENA_RESET_BACKUP_DIR")?.trim();
  return configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), ".cache", "terena-reset-backups");
}

function safeBackupId(backupId: string): boolean {
  return backupId.length > 0 && backupId.length <= 160 && BACKUP_ID_PATTERN.test(backupId);
}

function backupDirectory(root: string, backupId: string): string {
  if (!safeBackupId(backupId)) throw new Error("Backup identifier is not valid.");
  const resolvedRoot = path.resolve(root);
  const dir = path.resolve(resolvedRoot, backupId);
  if (path.dirname(dir) !== resolvedRoot) throw new Error("Backup path is not valid.");
  return dir;
}

export async function readTerenaWorldFingerprint(db: Db): Promise<TerenaWorldFingerprint> {
  const [state, characters, users, npps, elections, bills] = await Promise.all([
    gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { preset: 1, currentTurn: 1, isActive: 1, updatedAt: 1 } }
    ),
    charactersCollection(db).countDocuments(),
    usersCollection(db).countDocuments(),
    nppsCollection(db).countDocuments(),
    electionsCollection(db).countDocuments(),
    billsCollection(db).countDocuments(),
  ]);
  return {
    preset: state?.preset ?? null,
    currentTurn: typeof state?.currentTurn === "number" ? state.currentTurn : null,
    isActive: state?.isActive === true,
    updatedAt: state?.updatedAt instanceof Date ? state.updatedAt.toISOString() : null,
    characters,
    users,
    npps,
    elections,
    bills,
  };
}

async function writeLine(stream: NodeJS.WritableStream, line: string): Promise<void> {
  if (!stream.write(line)) {
    await new Promise<void>((resolve, reject) => {
      const onDrain = () => {
        stream.off("error", onError);
        resolve();
      };
      const onError = (error: Error) => {
        stream.off("drain", onDrain);
        reject(error);
      };
      stream.once("drain", onDrain);
      stream.once("error", onError);
    });
  }
}

async function finishStream(stream: NodeJS.WritableStream): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    stream.once("error", reject);
    stream.end(() => resolve());
  });
}

const BACKUP_INDEX_OPTIONS = [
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

async function readCollectionIndexes(db: Db, name: string): Promise<TerenaBackupIndex[]> {
  try {
    const rows = await rawWorldCollection(db, name).listIndexes().toArray();
    const specs: TerenaBackupIndex[] = [];
    for (const row of rows) {
      if (row.name === "_id_" || !row.key || typeof row.key !== "object") continue;
      const spec: Record<string, unknown> = { key: row.key };
      for (const key of BACKUP_INDEX_OPTIONS) {
        const value = Reflect.get(row, key);
        if (value !== undefined) spec[key] = value;
      }
      specs.push(spec);
    }
    return specs;
  } catch {
    return [];
  }
}

function worldDigestFromEntries(
  entries: Array<{ name: string; sha256: string; documents: number }>
): string {
  const hash = createHash("sha256");
  for (const entry of [...entries].sort((a, b) => a.name.localeCompare(b.name))) {
    hash.update(`${entry.name}\0${entry.sha256}\0${entry.documents}\n`);
  }
  return hash.digest("hex");
}

/** Admission lock and custody metadata are not world content and must not enter a snapshot. */
function canonicalWorldDocument(name: string, doc: Document): Document | null {
  if (isWorldCustodyDocument(name, doc as Record<string, unknown>)) return null;
  if (name !== "gameState" || doc._id !== "current" || !("resetAdmissionId" in doc)) return doc;
  const canonical = { ...doc };
  delete canonical.resetAdmissionId;
  return canonical;
}

/** Digest every world collection in a stable document order. */
export async function computeTerenaWorldDigest(db: Db): Promise<string> {
  const names = [...(await listWorldCollectionNames(db))].sort((a, b) => a.localeCompare(b));
  const entries: Array<{ name: string; sha256: string; documents: number }> = [];
  for (const name of names) {
    const hash = createHash("sha256");
    let documents = 0;
    for await (const doc of rawWorldCollection(db, name).find({}).sort({ _id: 1 })) {
      const canonical = canonicalWorldDocument(name, doc);
      if (!canonical) continue;
      hash.update(Buffer.from(`${BSON.EJSON.stringify(canonical, { relaxed: false })}\n`, "utf8"));
      documents += 1;
    }
    entries.push({ name, sha256: hash.digest("hex"), documents });
  }
  return worldDigestFromEntries(entries);
}

/** Write and verify a complete backup of the connected database. */
export async function createTerenaWorldBackup(
  db: Db,
  options: {
    backupRoot?: string;
    now?: Date;
    log?: (message: string) => void;
    /** Runs under the caller's fence before the snapshot is scanned. */
    beforeSnapshot?: (info: {
      backupId: string;
      createdAt: string;
      databaseName: string;
      directory: string;
    }) => Promise<void> | void;
  } = {}
): Promise<{ manifest: TerenaBackupManifest; directory: string; verified: true }> {
  const root = path.resolve(options.backupRoot ?? defaultTerenaBackupRoot());
  const now = options.now ?? new Date();
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const backupId = `terena-${stamp}-${randomBytes(3).toString("hex")}`;
  const dir = backupDirectory(root, backupId);
  await mkdir(dir, { recursive: true });
  try {
    await options.beforeSnapshot?.({
      backupId,
      createdAt: now.toISOString(),
      databaseName: db.databaseName,
      directory: dir,
    });
    const world = await readTerenaWorldFingerprint(db);
    const names = [...(await listWorldCollectionNames(db))].sort((a, b) => a.localeCompare(b));
    const collections: TerenaBackupCollection[] = [];
    let totalDocuments = 0;
    let totalBytes = 0;
    for (const name of names) {
      const file = `${encodeURIComponent(name)}.ejsonl`;
      const filePath = path.join(dir, file);
      const hash = createHash("sha256");
      let documents = 0;
      let bytes = 0;
      const stream = createWriteStream(filePath, { encoding: "utf8" });
      try {
        const cursor = rawWorldCollection(db, name).find({}).sort({ _id: 1 });
        for await (const doc of cursor) {
          const canonical = canonicalWorldDocument(name, doc);
          if (!canonical) continue;
          const line = `${BSON.EJSON.stringify(canonical, { relaxed: false })}\n`;
          const buffer = Buffer.from(line, "utf8");
          hash.update(buffer);
          bytes += buffer.length;
          documents += 1;
          await writeLine(stream, line);
        }
        await finishStream(stream);
      } catch (error) {
        stream.destroy();
        throw error;
      }
      const indexes = await readCollectionIndexes(db, name);
      collections.push({ name, file, documents, bytes, sha256: hash.digest("hex"), indexes });
      totalDocuments += documents;
      totalBytes += bytes;
      options.log?.(`Backed up ${name}: ${documents} document(s)`);
    }
    const manifest: TerenaBackupManifest = {
      version: TERENA_BACKUP_VERSION,
      backupId,
      databaseName: db.databaseName,
      createdAt: now.toISOString(),
      world,
      worldDigest: worldDigestFromEntries(collections),
      collections,
      totalDocuments,
      totalBytes,
    };
    await writeFile(
      path.join(dir, "manifest.json"),
      `${JSON.stringify(manifest, null, 2)}\n`,
      "utf8"
    );
    const currentDigest = await computeTerenaWorldDigest(db);
    if (currentDigest !== manifest.worldDigest) {
      throw new Error("The world changed while the backup was running. Stop turns and try again.");
    }
    const verification = await verifyTerenaBackupDirectory(root, backupId);
    if (!verification.ok) {
      throw new Error(`Backup verification failed: ${verification.failures.join("; ")}`);
    }
    return { manifest, directory: dir, verified: true };
  } catch (error) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

async function hashFile(
  filePath: string
): Promise<{ sha256: string; bytes: number; lines: number }> {
  const hash = createHash("sha256");
  let bytes = 0;
  let lines = 0;
  let lastByte = -1;
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(filePath);
    stream.on("data", (chunk) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      hash.update(buffer);
      bytes += buffer.length;
      for (const byte of buffer) {
        if (byte === 0x0a) lines += 1;
      }
      if (buffer.length > 0) lastByte = buffer[buffer.length - 1]!;
    });
    stream.on("error", reject);
    stream.on("end", () => resolve());
  });
  if (bytes > 0 && lastByte !== 0x0a) lines += 1;
  return { sha256: hash.digest("hex"), bytes, lines };
}

/** Re-open a backup and confirm every file matches its manifest digest and count. */
export async function verifyTerenaBackupDirectory(
  backupRoot: string,
  backupId: string
): Promise<TerenaBackupVerification> {
  const failures: string[] = [];
  let manifest: TerenaBackupManifest | null = null;
  let dir = "";
  try {
    dir = backupDirectory(backupRoot, backupId);
  } catch (error) {
    return {
      ok: false,
      manifest: null,
      directory: "",
      failures: [error instanceof Error ? error.message : "Invalid backup path"],
    };
  }
  try {
    const parsed = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8")) as unknown;
    if (!parsed || typeof parsed !== "object") throw new Error("Manifest is not an object");
    const candidate = parsed as TerenaBackupManifest;
    if (candidate.version !== TERENA_BACKUP_VERSION) throw new Error("Unknown manifest version");
    if (candidate.backupId !== backupId) throw new Error("Manifest backup id does not match");
    if (!Array.isArray(candidate.collections)) throw new Error("Manifest collections are missing");
    manifest = candidate;
  } catch (error) {
    return {
      ok: false,
      manifest: null,
      directory: dir,
      failures: [error instanceof Error ? error.message : "Manifest is unreadable"],
    };
  }
  if (!manifest)
    return { ok: false, manifest: null, directory: dir, failures: ["Manifest missing"] };
  const seen = new Set<string>();
  let totalDocuments = 0;
  for (const entry of manifest.collections) {
    if (!entry || typeof entry.name !== "string" || typeof entry.file !== "string") {
      failures.push("Manifest has an invalid collection entry");
      continue;
    }
    const encoded = `${encodeURIComponent(entry.name)}.ejsonl`;
    if (entry.file !== encoded || entry.file.includes("/") || entry.file.includes("\\")) {
      failures.push(`Collection file name is not valid for ${entry.name}`);
      continue;
    }
    if (seen.has(entry.name)) {
      failures.push(`Duplicate collection in manifest: ${entry.name}`);
      continue;
    }
    seen.add(entry.name);
    const filePath = path.join(dir, entry.file);
    try {
      await stat(filePath);
      const actual = await hashFile(filePath);
      if (actual.sha256 !== entry.sha256) failures.push(`Digest mismatch for ${entry.name}`);
      if (actual.bytes !== entry.bytes) failures.push(`Size mismatch for ${entry.name}`);
      if (actual.lines !== entry.documents)
        failures.push(`Document count mismatch for ${entry.name}`);
      totalDocuments += actual.lines;
    } catch (error) {
      failures.push(
        `Missing or unreadable backup file for ${entry.name}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }
  if (totalDocuments !== manifest.totalDocuments) {
    failures.push("Total document count does not match the manifest");
  }
  return { ok: failures.length === 0, manifest, directory: dir, failures };
}

/** Most recent backup directories that contain a readable manifest. */
export async function listRecentTerenaBackups(
  backupRoot = defaultTerenaBackupRoot(),
  limit = 8
): Promise<TerenaBackupSummary[]> {
  let entries: string[];
  try {
    entries = await readdir(path.resolve(backupRoot), { withFileTypes: true }).then((rows) =>
      rows.filter((row) => row.isDirectory()).map((row) => row.name)
    );
  } catch {
    return [];
  }
  const summaries: TerenaBackupSummary[] = [];
  for (const name of entries) {
    if (!safeBackupId(name)) continue;
    try {
      const manifest = JSON.parse(
        await readFile(path.join(path.resolve(backupRoot), name, "manifest.json"), "utf8")
      ) as TerenaBackupManifest;
      if (manifest.version !== TERENA_BACKUP_VERSION || manifest.backupId !== name) continue;
      summaries.push({
        backupId: manifest.backupId,
        createdAt: manifest.createdAt,
        databaseName: manifest.databaseName,
        totalDocuments: manifest.totalDocuments,
        totalBytes: manifest.totalBytes,
        collections: manifest.collections.length,
        verified: false,
      });
    } catch {
      // Ignore incomplete or unrelated directories.
    }
  }
  summaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return summaries.slice(0, Math.max(0, limit));
}

export interface TerenaRestoreResult {
  databaseName: string;
  backupId: string;
  sourceDatabaseName: string;
  collections: number;
  documents: number;
  indexesCreated: number;
  worldDigest: string;
  fingerprintMatches: boolean;
  warnings: string[];
}

const RESTORE_BATCH_SIZE = 500;

function assertRestoreCollectionName(name: string): void {
  if (
    !name ||
    name.length > 120 ||
    name.startsWith("system.") ||
    name.includes("$") ||
    name.includes("\0")
  ) {
    throw new Error(`Backup contains an unsupported collection name: ${name}`);
  }
}

/** Restore one verified backup into a database that has no user collections yet. */
export async function restoreTerenaBackupDirectory(options: {
  db: Db;
  backupRoot: string;
  backupId: string;
  log?: (message: string) => void;
}): Promise<TerenaRestoreResult> {
  const { db, backupRoot, backupId } = options;
  const verification = await verifyTerenaBackupDirectory(backupRoot, backupId);
  if (!verification.ok || !verification.manifest) {
    throw new Error(`Backup verification failed: ${verification.failures.join("; ")}`);
  }
  const manifest: TerenaBackupManifest = verification.manifest;
  const existing = (await db.listCollections({}, { nameOnly: true }).toArray()).filter(
    (entry) => !entry.name.startsWith("system.")
  );
  if (existing.length > 0) {
    throw new Error(
      `Restore target ${db.databaseName} is not empty (${existing.length} collection(s)). Use a new empty database.`
    );
  }

  const warnings: string[] = [];
  let documents = 0;
  let indexesCreated = 0;
  for (const entry of manifest.collections) {
    assertRestoreCollectionName(entry.name);
    const collection = rawWorldCollection(db, entry.name);
    await db.createCollection(entry.name);
    const filePath = path.join(verification.directory, entry.file);
    const lines = createInterface({
      input: createReadStream(filePath, { encoding: "utf8" }),
      crlfDelay: Infinity,
    });
    let batch: Document[] = [];
    let inserted = 0;
    for await (const line of lines) {
      if (!line.trim()) continue;
      const doc = BSON.EJSON.parse(line, { relaxed: false }) as Document;
      batch.push(doc);
      if (batch.length >= RESTORE_BATCH_SIZE) {
        await collection.insertMany(batch);
        inserted += batch.length;
        batch = [];
      }
    }
    if (batch.length > 0) {
      await collection.insertMany(batch);
      inserted += batch.length;
    }
    if (inserted !== entry.documents) {
      throw new Error(
        `Restore count mismatch for ${entry.name}: manifest ${entry.documents}, inserted ${inserted}.`
      );
    }
    documents += inserted;
    if (Array.isArray(entry.indexes)) {
      if (entry.indexes.length > 0) {
        await collection.createIndexes(entry.indexes as never);
        indexesCreated += entry.indexes.length;
      }
      const restoredIndexes = await collection.listIndexes().toArray();
      if (restoredIndexes.length !== entry.indexes.length + 1) {
        throw new Error(
          `Restore index mismatch for ${entry.name}: expected ${entry.indexes.length + 1}, found ${restoredIndexes.length}.`
        );
      }
    } else {
      warnings.push(`Backup did not record indexes for ${entry.name}; only the _id index exists.`);
    }
    options.log?.(`Restored ${entry.name}: ${inserted} document(s)`);
  }

  const totalDocuments = await Promise.all(
    manifest.collections.map((entry) => rawWorldCollection(db, entry.name).countDocuments())
  ).then((counts) => counts.reduce((sum, count) => sum + count, 0));
  if (totalDocuments !== manifest.totalDocuments) {
    throw new Error(
      `Restore total count mismatch: manifest ${manifest.totalDocuments}, restored ${totalDocuments}.`
    );
  }

  const [worldDigest, fingerprint] = await Promise.all([
    computeTerenaWorldDigest(db),
    readTerenaWorldFingerprint(db),
  ]);
  if (worldDigest !== manifest.worldDigest) {
    throw new Error("Restored world digest does not match the backup manifest.");
  }
  const fingerprintMatches = JSON.stringify(fingerprint) === JSON.stringify(manifest.world);
  if (!fingerprintMatches) {
    throw new Error("Restored world fingerprint does not match the backup manifest.");
  }

  return {
    databaseName: db.databaseName,
    backupId: manifest.backupId,
    sourceDatabaseName: manifest.databaseName,
    collections: manifest.collections.length,
    documents: totalDocuments,
    indexesCreated,
    worldDigest,
    fingerprintMatches,
    warnings,
  };
}
