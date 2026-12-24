import { rm } from "node:fs/promises";
import path from "node:path";
import { MongoClient, type Db } from "mongodb";
import {
  computeTerenaWorldDigest,
  readTerenaWorldFingerprint,
  restoreTerenaBackupDirectory,
  verifyTerenaBackupDirectory,
} from "@/lib/admin/terenaBackup";
import { createTerenaResetBackup, resetTerenaNativeWorld } from "@/lib/admin/terenaNativeReset";
import { TERENA_RESET_CONFIRMATION } from "@/lib/admin/terenaResetRules";
import { gameConfigCollection } from "@/lib/db/repositories/gameConfig";
import { gameStateCollection } from "@/lib/db/repositories/gameState";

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

/**
 * Backup, restore, interrupted reset and native reset qualification on a
 * disposable clone of the owner-testing world. The source world is read only.
 * Run with MONGODB_URI pointing at the lifecycle work database so the reset
 * database guard accepts the target, for example:
 * MONGODB_URI="mongodb://127.0.0.1:27018/lorsain-2-dev-terena-lifecycle-20261224?replicaSet=rs0"
 */
const SOURCE = process.env.LIFECYCLE_SOURCE_DB ?? "lorsain-2-dev-terena-owner-test-20261224-v2";
const WORK = process.env.LIFECYCLE_DB ?? "lorsain-2-dev-terena-lifecycle-20261224";
const RESTORED =
  process.env.LIFECYCLE_RESTORED_DB ?? "lorsain-2-dev-terena-lifecycle-restored-20261224";
const root = path.resolve(".cache/terena-lifecycle-backups");
const client = new MongoClient("mongodb://127.0.0.1:27018/?replicaSet=rs0", {
  serverSelectionTimeoutMS: 6000,
});

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`ASSERT: ${message}`);
}

for (const name of [WORK, RESTORED]) {
  assert(
    /^lorsain-2-dev-terena-lifecycle-[a-z0-9-]+$/.test(name),
    `Refusing lifecycle database outside the lifecycle name pattern: ${name}`
  );
}
assert(SOURCE !== WORK && SOURCE !== RESTORED, "Lifecycle clone must differ from its source");

async function cloneDb(src: Db, dst: Db): Promise<void> {
  const collections = (await src.listCollections().toArray()).filter(
    (entry) => entry.type === "collection" && !entry.name.startsWith("system.")
  );
  for (const entry of collections) {
    const rows = await src.collection(entry.name).find({}).toArray();
    if (rows.length > 0) await dst.collection(entry.name).insertMany(rows as never[]);
    else await dst.createCollection(entry.name).catch(() => {});
    const indexes = (await src.collection(entry.name).listIndexes().toArray()) as Array<
      Record<string, unknown>
    >;
    const specs: Array<Record<string, unknown>> = [];
    for (const index of indexes) {
      if (index.name === "_id_" || !index.key || typeof index.key !== "object") continue;
      const spec: Record<string, unknown> = { key: index.key };
      for (const key of INDEX_OPTIONS) if (index[key] !== undefined) spec[key] = index[key];
      specs.push(spec);
    }
    if (specs.length > 0) await dst.collection(entry.name).createIndexes(specs as never);
  }
}

function interruptedDb(db: Db): Db {
  let failed = false;
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === "collection") {
        return (name: string, ...rest: unknown[]) => {
          const real = (target.collection as (...args: unknown[]) => unknown)(name, ...rest);
          if (name !== "characters" || failed) return real;
          const collection = real as object;
          return new Proxy(collection, {
            get(colTarget, colProp) {
              if (colProp === "deleteMany") {
                return async () => {
                  failed = true;
                  throw new Error("simulated interruption during archive");
                };
              }
              const value = Reflect.get(colTarget, colProp);
              return typeof value === "function" ? value.bind(colTarget) : value;
            },
          });
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

try {
  await client.connect();
  const admin = client.db("admin");
  const hello = await admin.command({ hello: 1 });
  assert(hello.setName === "rs0" && hello.isWritablePrimary === true, "local rs0 primary required");
  const src = client.db(SOURCE);
  assert((await src.listCollections().toArray()).length > 100, "source world present");

  for (const name of [WORK, RESTORED]) await client.db(name).dropDatabase();
  await rm(root, { recursive: true, force: true });
  const db = client.db(WORK);
  await cloneDb(src, db);

  await gameStateCollection(db).updateOne(
    { _id: "current" },
    { $set: { isActive: true, isProcessing: false, nextScheduledTurn: null } }
  );
  const preUsers = await db
    .collection("users")
    .find({}, { projection: { username: 1 } })
    .toArray();
  const preUsernames = preUsers.map((row) => String(row.username)).sort();
  const preUserCount = preUsers.length;
  const preState = await gameStateCollection(db).findOne({ _id: "current" });
  console.log("PRE", JSON.stringify({ users: preUserCount, isActive: preState?.isActive }));

  // 1. Fenced backup includes its own audit record and keeps a stable digest.
  const backup = await createTerenaResetBackup(db, "lifecycle-admin", { backupRoot: root });
  const verification = await verifyTerenaBackupDirectory(root, backup.backupId);
  assert(verification.ok && verification.manifest, "backup verifies");
  const manifest = verification.manifest;
  const liveDigest = await computeTerenaWorldDigest(db);
  assert(liveDigest === manifest.worldDigest, "live digest equals backup digest after audit log");
  const liveFingerprint = await readTerenaWorldFingerprint(db);
  assert(
    JSON.stringify(liveFingerprint) === JSON.stringify(manifest.world),
    "fingerprint equals manifest after backup"
  );
  const backupState = await gameStateCollection(db).findOne({ _id: "current" });
  assert(backupState?.resetAdmissionId == null, "backup admission released");
  assert(backupState?.isActive === true, "backup did not pause or alter isActive");
  const adminLogCount = await db.collection("adminLogs").countDocuments();
  const adminLogEntry = await db
    .collection("adminLogs")
    .findOne({ action: "terena_reset_backup_created", details: { $regex: backup.backupId } });
  assert(adminLogEntry, "backup audit record exists");
  const manifestLogs = manifest.collections.find((entry) => entry.name === "adminLogs");
  assert(
    manifestLogs && manifestLogs.documents === adminLogCount,
    "backup snapshot includes the backup audit record"
  );
  console.log(
    "BACKUP_OK",
    JSON.stringify({
      id: backup.backupId,
      docs: manifest.totalDocuments,
      collections: manifest.collections.length,
      adminLogs: adminLogCount,
    })
  );

  // 2. An intervening write is refused and the claim leaves no trace.
  await db
    .collection("gameState")
    .updateOne({ _id: "current" } as never, { $set: { lifecycleTamper: "intervening write" } });
  const refused = await resetTerenaNativeWorld(db, {
    adminUsername: "lifecycle-admin",
    retainPlayerAccounts: true,
    confirmation: TERENA_RESET_CONFIRMATION,
    backupId: backup.backupId,
    backupRoot: root,
  });
  assert(refused.status === 409, `tampered reset refused (got ${refused.status})`);
  assert(
    String(refused.body.error).includes("changed since that backup"),
    "tampered reset explains stale world"
  );
  const afterRefusal = await gameStateCollection(db).findOne({ _id: "current" });
  assert(afterRefusal?.resetAdmissionId == null, "refused reset released admission");
  assert(afterRefusal?.isActive === true, "refused reset kept isActive");
  assert(
    String(afterRefusal?.updatedAt) === String(preState?.updatedAt),
    "refused reset kept updatedAt"
  );
  assert(
    (await db.collection("characters").countDocuments()) > 0,
    "refused reset did not delete characters"
  );
  await db
    .collection("gameState")
    .updateOne({ _id: "current" } as never, { $unset: { lifecycleTamper: "" } });
  assert((await computeTerenaWorldDigest(db)) === manifest.worldDigest, "reverted digest matches");
  console.log("INTERVENING_WRITE_REFUSED", JSON.stringify(refused.body.error));

  // 3. An interrupted reset fails, leaves maintenance on, and requires a fresh backup.
  const crashed = await resetTerenaNativeWorld(interruptedDb(db), {
    adminUsername: "lifecycle-admin",
    retainPlayerAccounts: true,
    confirmation: TERENA_RESET_CONFIRMATION,
    backupId: backup.backupId,
    backupRoot: root,
  });
  assert(crashed.status === 500, `interrupted reset fails (got ${crashed.status})`);
  const configAfterCrash = await gameConfigCollection(db).findOne(
    { _id: "default" },
    { projection: { maintenanceMode: 1 } }
  );
  assert(configAfterCrash?.maintenanceMode === "full", "interrupted reset leaves maintenance on");
  const stateAfterCrash = await gameStateCollection(db).findOne({ _id: "current" });
  assert(stateAfterCrash?.resetAdmissionId == null, "interrupted reset released admission lock");
  assert(stateAfterCrash?.isActive === false, "interrupted reset keeps world paused");
  const crashRetry = await resetTerenaNativeWorld(db, {
    adminUsername: "lifecycle-admin",
    retainPlayerAccounts: true,
    confirmation: TERENA_RESET_CONFIRMATION,
    backupId: backup.backupId,
    backupRoot: root,
  });
  assert(crashRetry.status === 409, "old backup refused after interrupted reset");
  await db
    .collection("adminLogs")
    .deleteMany({ action: "terena_native_reset", details: { $regex: "simulated interruption" } });
  console.log(
    "INTERRUPTED_RESET",
    JSON.stringify({ status: crashed.status, retry: crashRetry.status })
  );

  // 4. Restore the verified backup into a fresh database.
  const restored = await restoreTerenaBackupDirectory({
    db: client.db(RESTORED),
    backupRoot: root,
    backupId: backup.backupId,
  });
  assert(restored.fingerprintMatches, "restored fingerprint matches");
  assert(restored.worldDigest === manifest.worldDigest, "restored digest matches");
  const restoredDb = client.db(RESTORED);
  const restoredState = await gameStateCollection(restoredDb).findOne({ _id: "current" });
  assert(restoredState?.isActive === true, "restored world keeps pre-backup active state");
  const restoredUsers = (
    await restoredDb
      .collection("users")
      .find({}, { projection: { username: 1 } })
      .toArray()
  )
    .map((row) => String(row.username))
    .sort();
  assert(
    JSON.stringify(restoredUsers) === JSON.stringify(preUsernames),
    "restored accounts match source"
  );
  assert(
    (await restoredDb.collection("adminLogs").countDocuments()) === adminLogCount,
    "restored audit logs include the backup record"
  );
  assert(
    (await restoredDb.collection("characters").countDocuments()) > 0,
    "restored characters present"
  );
  console.log(
    "RESTORE_OK",
    JSON.stringify({
      docs: restored.documents,
      collections: restored.collections,
      indexes: restored.indexesCreated,
      users: restoredUsers.length,
    })
  );

  // 5. Fresh backup and authorized reset on the disposable native world.
  await gameConfigCollection(db).updateOne(
    { _id: "default" },
    {
      $set: {
        maintenanceMode: "off",
        maintenanceReason: "",
        maintenanceExpectedEnd: "",
        maintenanceEnabledBy: "",
        maintenanceEnabledAt: "",
      },
    }
  );
  // Revert the paused state from the interrupted attempt with a fresh reset baseline backup.
  await gameStateCollection(db).updateOne(
    { _id: "current" },
    { $set: { isActive: true, updatedAt: preState?.updatedAt } }
  );
  const freshBackup = await createTerenaResetBackup(db, "lifecycle-admin", { backupRoot: root });
  const reset = await resetTerenaNativeWorld(db, {
    adminUsername: "lifecycle-admin",
    retainPlayerAccounts: true,
    confirmation: TERENA_RESET_CONFIRMATION,
    backupId: freshBackup.backupId,
    backupRoot: root,
  });
  assert(
    reset.status === 200,
    `reset succeeds (got ${reset.status}: ${JSON.stringify(reset.body.error)})`
  );
  const finalState = await gameStateCollection(db).findOne({ _id: "current" });
  assert(finalState?.currentTurn === 1, "reset reaches turn 1");
  assert(finalState?.currentYear === 2028 && finalState?.startingYear === 2028, "reset year 2028");
  assert(finalState?.isActive === false, "reset world paused");
  assert(finalState?.resetAdmissionId == null, "reset leaves no admission lock");
  const finalConfig = await gameConfigCollection(db).findOne(
    { _id: "default" },
    { projection: { maintenanceMode: 1 } }
  );
  assert(finalConfig?.maintenanceMode === "full", "reset leaves maintenance on");
  const postUsers = (
    await db
      .collection("users")
      .find({}, { projection: { username: 1 } })
      .toArray()
  )
    .map((row) => String(row.username))
    .sort();
  assert(
    JSON.stringify(postUsers) === JSON.stringify(preUsernames),
    "reset preserved every account"
  );
  assert(
    (await db.collection("adminLogs").countDocuments()) >= adminLogCount,
    "reset kept audit logs"
  );
  assert((await db.collection("npps").countDocuments()) > 500, "native opening NPPs seeded");
  assert((await db.collection("enactedLaws").countDocuments()) > 50, "Terena opening laws seeded");
  const stale = await resetTerenaNativeWorld(db, {
    adminUsername: "lifecycle-admin",
    retainPlayerAccounts: true,
    confirmation: TERENA_RESET_CONFIRMATION,
    backupId: freshBackup.backupId,
    backupRoot: root,
  });
  assert(stale.status === 409, "pre-reset backup is stale after reset");
  console.log(
    "RESET_OK",
    JSON.stringify({
      turn: finalState.currentTurn,
      year: finalState.currentYear,
      users: postUsers.length,
      npps: await db.collection("npps").countDocuments(),
      laws: await db.collection("enactedLaws").countDocuments(),
      staleRetry: stale.status,
    })
  );

  await rm(root, { recursive: true, force: true });
  console.log("LIFECYCLE_OK");
} finally {
  await client.close();
}
process.exit(0);
