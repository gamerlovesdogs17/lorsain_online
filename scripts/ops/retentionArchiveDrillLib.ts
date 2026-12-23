/**
 * Isolated local archive/restore primitives for the Stage 8 retention drill.
 * Mirrors the production archive format (canonical Extended JSON NDJSON,
 * gzipped parts, SHA-256 manifest) without R2 or production credentials.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { EJSON, type Document } from "bson";

export const DRILL_DATABASE_PATTERN = /^lorsain-2-test-retention-drill-[a-z0-9-]+$/;
export const DRILL_ARCHIVE_PART_DOCS = 512;
export const DRILL_ARCHIVE_PART_BYTES = 4_000_000;

export interface ArchivePartManifest {
  key: string;
  documents: number;
  uncompressedBytes: number;
  compressedBytes: number;
  sha256: string;
}

export interface LocalArchiveManifest {
  version: 1;
  database: string;
  collection: string;
  cutoff: number;
  stamp: string;
  documents: number;
  uncompressedBytes: number;
  compressedBytes: number;
  digest: string;
  parts: ArchivePartManifest[];
}

export function assertIsolatedDrillTarget(uri: string): {
  host: string;
  port: string;
  replicaSet: string | null;
} {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error("Drill URI must be a valid mongodb:// URL");
  }
  if (parsed.protocol !== "mongodb:") {
    throw new Error("Drill URI must use mongodb:// on loopback");
  }
  if (!["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname)) {
    throw new Error("Retention drill refuses non-loopback MongoDB targets");
  }
  if (parsed.pathname && parsed.pathname !== "/") {
    throw new Error("Pass the drill database name separately, not in the URI path");
  }
  return {
    host: parsed.hostname,
    port: parsed.port || "27017",
    replicaSet: parsed.searchParams.get("replicaSet"),
  };
}

export function assertDrillDatabaseName(name: string): void {
  if (!DRILL_DATABASE_PATTERN.test(name)) {
    throw new Error("Retention drill database must match lorsain-2-test-retention-drill-<suffix>");
  }
}

export function canonicalDocumentId(doc: Document): string {
  return EJSON.stringify(doc._id ?? null, { relaxed: false });
}

export function canonicalLine(doc: Document): string {
  return EJSON.stringify(doc, { relaxed: false });
}

export function canonicalDigest(docs: readonly Document[]): string {
  const lines = docs
    .map((doc) => ({ id: canonicalDocumentId(doc), line: canonicalLine(doc) }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((entry) => entry.line);
  const hash = createHash("sha256");
  for (const line of lines) hash.update(line).update("\n");
  return hash.digest("hex");
}

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

/** Write archive parts in the production NDJSON.gz layout and return a manifest. */
export function writeLocalArchive(params: {
  archiveDir: string;
  database: string;
  collection: string;
  cutoff: number;
  stamp: string;
  documents: readonly Document[];
}): LocalArchiveManifest {
  assertDrillDatabaseName(params.database);
  const prefix = join(
    params.archiveDir,
    "retention",
    params.database,
    params.collection,
    `turn-lt-${params.cutoff}-${params.stamp}`
  );
  mkdirSync(join(params.archiveDir, "retention", params.database, params.collection), {
    recursive: true,
  });
  const parts: ArchivePartManifest[] = [];
  let part = 0;
  let batch: string[] = [];
  let batchBytes = 0;
  let uncompressedBytes = 0;
  const flush = () => {
    if (batch.length === 0) return;
    const uncompressed = Buffer.from(batch.join("\n") + "\n", "utf8");
    const compressed = gzipSync(uncompressed, { level: 9 });
    const key = `${prefix}-part-${String(part).padStart(4, "0")}.ndjson.gz`;
    writeFileSync(key, compressed);
    parts.push({
      key,
      documents: batch.length,
      uncompressedBytes: uncompressed.length,
      compressedBytes: compressed.length,
      sha256: sha256(compressed),
    });
    uncompressedBytes += uncompressed.length;
    batch = [];
    batchBytes = 0;
    part += 1;
  };
  for (const doc of params.documents) {
    const line = canonicalLine(doc);
    const bytes = Buffer.byteLength(line) + 1;
    if (batchBytes + bytes > DRILL_ARCHIVE_PART_BYTES) flush();
    batch.push(line);
    batchBytes += bytes;
    if (batch.length >= DRILL_ARCHIVE_PART_DOCS) flush();
  }
  flush();
  return {
    version: 1,
    database: params.database,
    collection: params.collection,
    cutoff: params.cutoff,
    stamp: params.stamp,
    documents: params.documents.length,
    uncompressedBytes,
    compressedBytes: parts.reduce((sum, entry) => sum + entry.compressedBytes, 0),
    digest: canonicalDigest(params.documents),
    parts,
  };
}

/** Verify every archive part checksum, decode strict EJSON, and match the source digest. */
export function verifyLocalArchive(manifest: LocalArchiveManifest): Document[] {
  const docs: Document[] = [];
  for (const part of manifest.parts) {
    const compressed = readFileSync(part.key);
    if (sha256(compressed) !== part.sha256) {
      throw new Error(`Archive part checksum mismatch: ${part.key}`);
    }
    const uncompressed = gunzipSync(compressed);
    if (uncompressed.length !== part.uncompressedBytes) {
      throw new Error(`Archive part size mismatch: ${part.key}`);
    }
    const lines = uncompressed
      .toString("utf8")
      .split("\n")
      .filter((line) => line.length > 0);
    if (lines.length !== part.documents) {
      throw new Error(`Archive part document count mismatch: ${part.key}`);
    }
    for (const line of lines) docs.push(EJSON.parse(line, { relaxed: false }) as Document);
  }
  if (docs.length !== manifest.documents) {
    throw new Error("Archive document count does not match manifest");
  }
  if (canonicalDigest(docs) !== manifest.digest) {
    throw new Error("Archive document digest does not match manifest");
  }
  return docs;
}
