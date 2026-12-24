import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ObjectId, type Db } from "mongodb";
import { afterEach, describe, expect, it } from "vitest";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import {
  computeTerenaWorldDigest,
  createTerenaWorldBackup,
  listRecentTerenaBackups,
  verifyTerenaBackupDirectory,
} from "./terenaBackup";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function fixtureDb() {
  const memory = createInMemoryDb();
  memory.seed("gameState", [
    {
      _id: "current",
      preset: "2028-default",
      currentTurn: 3,
      isActive: false,
      updatedAt: new Date("2026-12-23T12:00:00Z"),
    },
  ]);
  memory.seed("characters", [{ _id: new ObjectId(), name: "Test Character" }]);
  memory.seed("users", [
    { _id: new ObjectId(), username: "admin", role: "admin", isAdmin: true },
    { _id: new ObjectId(), username: "player", role: "player" },
  ]);
  memory.seed("npps", [{ _id: new ObjectId(), name: "Test NPP" }]);
  memory.seed("bills", [
    { _id: new ObjectId(), title: "Test Bill", at: new Date("2026-01-02T00:00:00Z") },
    { _id: new ObjectId(), title: "Second Bill", nested: { amount: 12.5 } },
  ]);
  const db = Object.assign(memory, {
    databaseName: "lorsain-2-dev-terena-backup-check",
    listCollections: () => ({
      toArray: async () =>
        [...memory.collections.keys()].map((name) => ({ name, type: "collection" })),
    }),
  }) as unknown as Db;
  return { db, memory };
}

describe("Terena pre-reset backup", () => {
  it("writes every collection, counts documents and verifies the manifest", async () => {
    const { db, memory } = fixtureDb();
    const root = await mkdtemp(path.join(os.tmpdir(), "terena-backup-test-"));
    tempDirs.push(root);
    const created = await createTerenaWorldBackup(db, {
      backupRoot: root,
      now: new Date("2026-12-23T13:00:00Z"),
    });
    expect(created.verified).toBe(true);
    expect(created.manifest.worldDigest).toMatch(/^[a-f0-9]{64}$/);
    expect(await computeTerenaWorldDigest(db)).toBe(created.manifest.worldDigest);
    expect(created.manifest.databaseName).toBe("lorsain-2-dev-terena-backup-check");
    expect(created.manifest.world).toMatchObject({
      preset: "2028-default",
      currentTurn: 3,
      characters: 1,
      users: 2,
      npps: 1,
      bills: 2,
      elections: 0,
    });
    const byName = new Map(created.manifest.collections.map((entry) => [entry.name, entry]));
    expect(byName.get("bills")?.documents).toBe(2);
    expect(byName.get("users")?.documents).toBe(2);
    expect(created.manifest.totalDocuments).toBe(7);
    const verification = await verifyTerenaBackupDirectory(root, created.manifest.backupId);
    expect(verification.ok).toBe(true);
    expect(verification.failures).toEqual([]);
    memory.seed("bills", [{ _id: new ObjectId(), title: "Added after backup" }]);
    expect(await computeTerenaWorldDigest(db)).not.toBe(created.manifest.worldDigest);
    const backups = await listRecentTerenaBackups(root);
    expect(backups).toHaveLength(1);
    expect(backups[0]).toMatchObject({
      backupId: created.manifest.backupId,
      databaseName: "lorsain-2-dev-terena-backup-check",
      totalDocuments: 7,
    });
  });

  it("excludes admission lock metadata and snapshots a pre-scan hook", async () => {
    const { db, memory } = fixtureDb();
    memory.collection("gameState").docs[0].resetAdmissionId = "claim-id";
    const root = await mkdtemp(path.join(os.tmpdir(), "terena-backup-test-"));
    tempDirs.push(root);
    const created = await createTerenaWorldBackup(db, {
      backupRoot: root,
      beforeSnapshot: async ({ backupId }) => {
        memory.seed("adminLogs", [{ _id: new ObjectId(), action: "backup", details: backupId }]);
      },
    });
    const users = created.manifest.collections.find((entry) => entry.name === "adminLogs");
    expect(users?.documents).toBe(1);
    expect(created.manifest.worldDigest).toBe(await computeTerenaWorldDigest(db));
    const gameStateFile = created.manifest.collections.find((entry) => entry.name === "gameState")!;
    const file = await readFile(path.join(created.directory, gameStateFile.file), "utf8");
    expect(file).not.toContain("resetAdmissionId");
    expect(created.manifest.worldDigest).toBe(await computeTerenaWorldDigest(db));
    delete memory.collection("gameState").docs[0].resetAdmissionId;
    expect(await computeTerenaWorldDigest(db)).toBe(created.manifest.worldDigest);
  });

  it("fails and removes the backup when the world changes during the backup", async () => {
    const { db, memory } = fixtureDb();
    const root = await mkdtemp(path.join(os.tmpdir(), "terena-backup-test-"));
    tempDirs.push(root);
    let billsCollectionCalls = 0;
    const wrapped = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === "collection") {
          return (name: string, ...rest: unknown[]) => {
            if (name === "bills") {
              billsCollectionCalls += 1;
              // Call 1 is the fingerprint count, call 2 streams the backup file,
              // call 3 is the final digest. Mutate just before the digest pass.
              if (billsCollectionCalls === 3) {
                memory.seed("bills", [{ _id: new ObjectId(), title: "Late bill" }]);
              }
            }
            return (target.collection as (...args: unknown[]) => unknown)(name, ...rest);
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    await expect(createTerenaWorldBackup(wrapped, { backupRoot: root })).rejects.toThrow(
      /changed while the backup/
    );
    expect(await listRecentTerenaBackups(root)).toEqual([]);
  });

  it("detects tampered files and missing backups during verification", async () => {
    const { db } = fixtureDb();
    const root = await mkdtemp(path.join(os.tmpdir(), "terena-backup-test-"));
    tempDirs.push(root);
    const created = await createTerenaWorldBackup(db, { backupRoot: root });
    const backupId = created.manifest.backupId;
    const bills = created.manifest.collections.find((entry) => entry.name === "bills")!;
    const billsPath = path.join(created.directory, bills.file);
    const original = await readFile(billsPath, "utf8");
    await writeFile(billsPath, `${original}{"tampered":true}\n`, "utf8");
    const tampered = await verifyTerenaBackupDirectory(root, backupId);
    expect(tampered.ok).toBe(false);
    expect(tampered.failures.join(" ")).toContain("bills");
    const missing = await verifyTerenaBackupDirectory(root, "terena-does-not-exist");
    expect(missing.ok).toBe(false);
  });

  it("rejects unsafe backup identifiers", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "terena-backup-test-"));
    tempDirs.push(root);
    const traversal = await verifyTerenaBackupDirectory(root, "../escape");
    expect(traversal.ok).toBe(false);
    expect(traversal.failures.length).toBeGreaterThan(0);
    expect(await listRecentTerenaBackups(path.join(root, "missing"))).toEqual([]);
  });
});
