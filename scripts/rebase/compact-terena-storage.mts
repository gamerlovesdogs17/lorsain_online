import { MongoClient } from "mongodb";
import {
  acquireWorldMaintenanceLease,
  assertWorldMaintenanceLeaseHeld,
  releaseWorldMaintenanceLease,
} from "@/lib/admin/worldMaintenanceCustody";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { drainRetentionBacklog } from "@/lib/retention/maintenance";
import { assertLocalReplicaPrimary, localMongoTarget } from "./check-local-runtime.mjs";

const KEY_COLLECTIONS = [
  "bankMoneyMoves",
  "ledgerEntries",
  "financialTxLog",
  "actionAuditLog",
  "indexFundTransactions",
  "producerEconomyTurnChunks",
  "producerEconomyTurns",
  "economicVitalSigns",
] as const;

const PROTECTED_NAMES = [
  "lorsain-2-dev-terena-processing-living-world-final-5y-20261224",
  "lorsain-2-dev-terena-processing-living-world-final-10y-20261224",
  "lorsain-2-dev-terena-processing-living-world-final-25y-20261224",
  "lorsain-2-dev-terena-owner-test-20261224-v2",
  "lorsain-2-dev-terena-processing-internal-alpha-s55d-20261222",
  "lorsain-2-dev-terena-processing-internal-alpha-20261220-s21",
] as const;

const PROTECTED_PATTERN = /(final-(5y|10y|25y)|owner-test|lifecycle|internal-alpha|s21|s55d)/;

interface Args {
  database?: string;
  apply: boolean;
  drainRetention: boolean;
  all: boolean;
  collections?: string[];
  help: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { apply: false, drainRetention: false, all: false, help: false };
  for (const arg of argv) {
    if (arg === "--apply") args.apply = true;
    else if (arg === "--dry-run") args.apply = false;
    else if (arg === "--drain-retention") args.drainRetention = true;
    else if (arg === "--all") args.all = true;
    else if (arg === "--help" || arg === "-h") args.help = true;
    else if (arg.startsWith("--database=")) args.database = arg.slice("--database=".length);
    else if (arg.startsWith("--collections="))
      args.collections = arg
        .slice("--collections=".length)
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
}

function assertAllowedTarget(database: string): void {
  if (
    !/^lorsain-2-dev-terena-(dbstorage|living-world)-[a-z0-9-]+$/.test(database) &&
    !/^lorsain-2-dev-terena-processing-living-world-[a-z0-9-]+$/.test(database)
  ) {
    throw new Error(
      "Refusing database: use a disposable lorsain-2-dev-terena-dbstorage-* clone or a non-preserved living-world target."
    );
  }
  if (
    (PROTECTED_NAMES as readonly string[]).includes(database) ||
    PROTECTED_PATTERN.test(database)
  ) {
    throw new Error(`Refusing preserved or in-use world: ${database}`);
  }
}

function usage(): void {
  console.log(`Usage: npx tsx scripts/rebase/compact-terena-storage.mts --database=<name> [options]

Options:
  --dry-run                 Report the plan and change nothing (default).
  --apply                   Acquire maintenance custody, drain retention and compact collections.
  --drain-retention         Run bounded money-journal and producer-receipt prune batches to idle.
  --collections=a,b         Compact the named collections instead of the default key set.
  --all                     Compact every non-system collection with allocated storage.
  --help                    Show this message.

Targets must be local rs0 disposable clones. Preserved worlds are refused.`);
}

function mib(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    usage();
    return;
  }
  const database = args.database ?? process.env.MONGODB_DB ?? "";
  if (!database) throw new Error("Supply --database=<name>.");
  assertAllowedTarget(database);

  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    assertLocalReplicaPrimary(await client.db("admin").command({ hello: 1 }));
    const db = client.db(database);
    const state = await gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { currentTurn: 1, isProcessing: 1 } }
    );
    if (state?.isProcessing === true) {
      throw new Error("Refusing: the world is processing a turn. Retry after the turn commits.");
    }
    const existing = (await db.listCollections().toArray())
      .filter((row) => !row.name.startsWith("system.") && row.type !== "view")
      .map((row) => row.name);
    let targets: string[];
    if (args.all) {
      targets = existing;
    } else if (args.collections && args.collections.length > 0) {
      const unknown = args.collections.filter((name) => !existing.includes(name));
      if (unknown.length > 0) throw new Error(`Unknown collection(s): ${unknown.join(", ")}`);
      targets = args.collections;
    } else {
      targets = KEY_COLLECTIONS.filter((name) => existing.includes(name));
    }

    const before = await db.stats();
    console.log(
      JSON.stringify({
        mode: args.apply ? "apply" : "dry-run",
        database,
        turn: state?.currentTurn ?? null,
        collections: targets.length,
        before: {
          objects: before.objects,
          dataSize: before.dataSize,
          storageSize: before.storageSize,
          indexSize: before.indexSize,
          totalSize: before.totalSize,
        },
      })
    );
    if (!args.apply) {
      console.log(
        JSON.stringify({
          plan: {
            maintenanceCustody: true,
            drainRetention: args.drainRetention,
            compact: targets,
          },
        })
      );
      return;
    }

    const lease = await acquireWorldMaintenanceLease(db, {
      kind: "backup",
      owner: "storage-compaction",
    });
    try {
      await assertWorldMaintenanceLeaseHeld(db, lease.leaseId);
      if (args.drainRetention) {
        const drained = await drainRetentionBacklog(db);
        console.log(JSON.stringify({ retention: drained }));
        await assertWorldMaintenanceLeaseHeld(db, lease.leaseId);
      }
      const rows: Array<Record<string, number | string>> = [];
      for (const name of targets) {
        await assertWorldMaintenanceLeaseHeld(db, lease.leaseId);
        const stats = await db
          .collection(name)
          .aggregate([{ $collStats: { storageStats: { scale: 1 } } }])
          .toArray();
        const storageBefore = Number(stats[0]?.storageStats?.storageSize ?? 0);
        if (storageBefore <= 0) continue;
        await db.command({ compact: name, force: true });
        const afterStats = await db
          .collection(name)
          .aggregate([{ $collStats: { storageStats: { scale: 1 } } }])
          .toArray();
        const storageAfter = Number(afterStats[0]?.storageStats?.storageSize ?? 0);
        rows.push({
          collection: name,
          storageBefore,
          storageAfter,
          freed: storageBefore - storageAfter,
        });
      }
      await assertWorldMaintenanceLeaseHeld(db, lease.leaseId);
      const after = await db.stats();
      console.log(JSON.stringify({ compacted: rows }));
      console.log(
        JSON.stringify({
          after: {
            objects: after.objects,
            dataSize: after.dataSize,
            storageSize: after.storageSize,
            indexSize: after.indexSize,
            totalSize: after.totalSize,
          },
          reclaimed: {
            storage: before.storageSize - after.storageSize,
            total: before.totalSize - after.totalSize,
          },
          storageBefore: mib(before.storageSize),
          storageAfter: mib(after.storageSize),
        })
      );
    } finally {
      await releaseWorldMaintenanceLease(db, lease.leaseId);
    }
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
