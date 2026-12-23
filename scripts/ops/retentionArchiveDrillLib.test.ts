import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Decimal128, ObjectId, type Document } from "mongodb";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertDrillDatabaseName,
  assertIsolatedDrillTarget,
  canonicalDigest,
  verifyLocalArchive,
  writeLocalArchive,
} from "./retentionArchiveDrillLib";

const tempDirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "retention-drill-test-"));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const fixtureDocs: Document[] = [
  {
    _id: new ObjectId("650000000000000000000001"),
    turn: 12,
    amount: Decimal128.fromString("1234.50"),
    createdAt: new Date("2030-01-02T03:04:05.000Z"),
    nested: { a: 1, b: [true, null, "x"] },
  },
  {
    _id: "vital:7" as never,
    turn: 7,
    payload: "x".repeat(5000),
  },
  {
    _id: new ObjectId("650000000000000000000002"),
    turn: 9,
    amount: Decimal128.fromString("0.01"),
  },
];

describe("retention archive drill primitives", () => {
  it("accepts only loopback drill targets and disposable database names", () => {
    expect(assertIsolatedDrillTarget("mongodb://127.0.0.1:27018/?replicaSet=rs0")).toEqual({
      host: "127.0.0.1",
      port: "27018",
      replicaSet: "rs0",
    });
    expect(() => assertIsolatedDrillTarget("mongodb://db.example.com:27018/")).toThrow(
      /non-loopback/
    );
    expect(() =>
      assertIsolatedDrillTarget("mongodb://127.0.0.1:27018/lorsain-2-dev-world")
    ).toThrow(/separately/);
    expect(() => assertDrillDatabaseName("lorsain-2-dev-terena-processing-living-world-x")).toThrow(
      /lorsain-2-test-retention-drill/
    );
    expect(() => assertDrillDatabaseName("lorsain-2-test-retention-drill-abc123")).not.toThrow();
  });

  it("writes canonical gzipped parts, verifies checksums and restores exact BSON types", () => {
    const dir = tempDir();
    const manifest = writeLocalArchive({
      archiveDir: dir,
      database: "lorsain-2-test-retention-drill-fixture",
      collection: "financialTxLog",
      cutoff: 20,
      stamp: "fixture",
      documents: fixtureDocs,
    });
    expect(manifest.documents).toBe(3);
    expect(manifest.compressedBytes).toBeLessThan(manifest.uncompressedBytes);
    expect(manifest.digest).toBe(canonicalDigest(fixtureDocs));
    const decoded = verifyLocalArchive(manifest);
    expect(canonicalDigest(decoded)).toBe(manifest.digest);
    expect(decoded[0].amount).toBeInstanceOf(Decimal128);
    expect((decoded[0]._id as ObjectId).toHexString()).toBe("650000000000000000000001");
    expect(decoded[0].createdAt).toBeInstanceOf(Date);
    expect(decoded[1]._id).toBe("vital:7");
  });

  it("rejects a tampered archive part before restore", () => {
    const dir = tempDir();
    const manifest = writeLocalArchive({
      archiveDir: dir,
      database: "lorsain-2-test-retention-drill-fixture",
      collection: "financialTxLog",
      cutoff: 20,
      stamp: "fixture",
      documents: fixtureDocs,
    });
    const part = manifest.parts[0];
    const bytes = readFileSync(part.key);
    bytes[bytes.length - 1] ^= 0xff;
    writeFileSync(part.key, bytes);
    expect(() => verifyLocalArchive(manifest)).toThrow(/checksum mismatch/);
  });

  it("splits large archives into bounded canonical parts with the same digest", () => {
    const dir = tempDir();
    const docs = Array.from({ length: 600 }, (_, index) => ({
      _id: `row:${String(index).padStart(4, "0")}` as never,
      turn: index,
      payload: "y".repeat(100),
    }));
    const manifest = writeLocalArchive({
      archiveDir: dir,
      database: "lorsain-2-test-retention-drill-fixture",
      collection: "economicVitalSigns",
      cutoff: 20,
      stamp: "fixture",
      documents: docs,
    });
    expect(manifest.parts.length).toBeGreaterThan(1);
    expect(manifest.parts.map((part) => part.documents)).toEqual([512, 88]);
    expect(canonicalDigest(verifyLocalArchive(manifest))).toBe(canonicalDigest(docs));
  });
});
