/**
 * Restore one verified Terena backup into an empty local target database.
 * `restoreTerenaBackupDirectory` holds the exclusive restore custody lease,
 * renews it for long runs and refuses non-empty targets or concurrent restores.
 */
import { MongoClient } from "mongodb";
import { defaultTerenaBackupRoot, listRecentTerenaBackups } from "@/lib/admin/terenaBackup";
import { restoreTerenaBackupDirectory } from "@/lib/admin/terenaBackup";

const args = new Map(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith("--"))
    .map((arg) => {
      const [key, ...value] = arg.replace(/^--/, "").split("=");
      return [key, value.join("=") || "true"] as const;
    })
);

const backupId = args.get("backup-id");
const target = args.get("target-database");
const backupRoot = args.get("backup-root") ?? defaultTerenaBackupRoot();
const mongoBase = process.env.TERENA_RESTORE_MONGO_BASE ?? "mongodb://127.0.0.1:27018";
const leaseTtlRaw = args.get("lease-ttl-ms");
const leaseTtlMs = leaseTtlRaw != null ? Number(leaseTtlRaw) : undefined;
if (leaseTtlMs != null && (!Number.isFinite(leaseTtlMs) || leaseTtlMs <= 0)) {
  throw new Error("--lease-ttl-ms must be a positive number of milliseconds.");
}

if (!backupId) {
  const recent = await listRecentTerenaBackups(backupRoot, 5);
  console.error(
    "Usage: npx tsx scripts/rebase/restore-terena-backup.mts --backup-id=<id> --target-database=<name>"
  );
  if (recent.length > 0) {
    console.error("Recent backups:");
    for (const row of recent)
      console.error(`- ${row.backupId} (${row.databaseName}, ${row.createdAt})`);
  }
  process.exit(1);
}
if (!target || !/^lorsain-[a-z0-9-]+$/.test(target)) {
  throw new Error(
    "Target must be an empty local database named lorsain-<suffix> (lowercase letters, digits and hyphens)."
  );
}
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(mongoBase)) {
  throw new Error("Restore only connects to a local MongoDB.");
}

const client = new MongoClient(`${mongoBase}/?replicaSet=rs0`, {
  serverSelectionTimeoutMS: 6000,
});

try {
  await client.connect();
  const hello = await client.db("admin").command({ hello: 1 });
  if (hello.setName !== "rs0" || hello.isWritablePrimary !== true) {
    throw new Error("Restore requires the local writable rs0 replica set primary.");
  }
  const result = await restoreTerenaBackupDirectory({
    db: client.db(target),
    backupRoot,
    backupId,
    ...(leaseTtlMs != null ? { leaseTtlMs } : {}),
    log: (message) => console.log(message),
  });
  console.log(JSON.stringify(result, null, 2));
  console.log("RESTORE_OK");
} finally {
  await client.close();
}
