#!/usr/bin/env tsx
// scripts/run-migrations.ts
//
// Run pending migrations against MONGODB_URI, or inspect and recover the world
// upgrade gate.
//
// Usage:
//   npm run migrate                    # apply all pending
//   npm run migrate:dry-run            # show what would run, no writes
//   npx tsx scripts/run-migrations.ts --status
//   npx tsx scripts/run-migrations.ts --only=add-perf-indexes
//   npx tsx scripts/run-migrations.ts --from=2026-05-05-cleanup-duplicate-tariff-pulses
//   npx tsx scripts/run-migrations.ts --only=add-perf-indexes --force
//   npx tsx scripts/run-migrations.ts --only=<id> --recover-interrupted
//   npx tsx scripts/run-migrations.ts --only=<id> --recover-failed
//   npx tsx scripts/run-migrations.ts --maintenance-on --reason="schema cutover"
//   npx tsx scripts/run-migrations.ts --maintenance-off
//   npx tsx scripts/run-migrations.ts --release-lock
//   npx tsx scripts/run-migrations.ts --clear-failure --reason="manual repair verified"
//
// Flags:
//   --dry-run            don't write markers or journal state; pass dryRun=true into each migration
//   --only=a,b,c         only run the named migrations (comma-separated; preserves registry order).
//                        --only can ALSO name a ROLLBACK_MIGRATIONS or HELD_MIGRATIONS entry,
//                        which the automatic (no-flag) run never touches.
//   --from=id            run from this id onward
//   --force              with --only, re-run even if marker exists (idempotent migrations only)
//   --status             print the upgrade gate, lock, maintenance and pending migration state
//   --recover-interrupted  take over an upgrade interrupted by a dead runner (after inspection)
//   --recover-failed     retry a failed non-idempotent migration after manual verification
//   --maintenance-on     block turns with an explicit maintenance window (--reason required)
//   --maintenance-off    end maintenance mode
//   --release-lock       remove an expired upgrade lease
//   --clear-failure      clear a failed upgrade journal entry after manual recovery (--reason required)
//   --actor=<name>       operator recorded in maintenance/recovery journal entries

import { userInfo } from "node:os";
import { connectDb, closeDb } from "./utils/db";
import { runMigrations } from "../src/lib/migrations/runner";
import { MIGRATIONS, ROLLBACK_MIGRATIONS, HELD_MIGRATIONS } from "../src/lib/migrations/registry";
import { migrationsRunCollection } from "../src/lib/db/repositories/migrationsRun";
import type { MigrationMarker } from "../src/lib/migrations/types";
import {
  clearUpgradeFailure,
  forceReleaseUpgradeLock,
  readUpgradeLock,
  readUpgradeState,
  readWorldUpgradeGate,
  setWorldMaintenanceMode,
  UPGRADE_LOCK_ID,
  UPGRADE_STATE_ID,
  MAINTENANCE_STATE_ID,
} from "../src/lib/migrations/upgradeGate";

interface ParsedArgs {
  dryRun: boolean;
  only?: string[];
  from?: string;
  force: boolean;
  status: boolean;
  recoverInterrupted: boolean;
  recoverFailed: boolean;
  maintenanceOn: boolean;
  maintenanceOff: boolean;
  releaseLock: boolean;
  clearFailure: boolean;
  reason?: string;
  actor?: string;
}

function parseArgs(argv: string[]): ParsedArgs {
  const args: ParsedArgs = {
    dryRun: false,
    force: false,
    status: false,
    recoverInterrupted: false,
    recoverFailed: false,
    maintenanceOn: false,
    maintenanceOff: false,
    releaseLock: false,
    clearFailure: false,
  };
  for (const arg of argv) {
    if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--force") args.force = true;
    else if (arg === "--status") args.status = true;
    else if (arg === "--recover-interrupted") args.recoverInterrupted = true;
    else if (arg === "--recover-failed") args.recoverFailed = true;
    else if (arg === "--maintenance-on") args.maintenanceOn = true;
    else if (arg === "--maintenance-off") args.maintenanceOff = true;
    else if (arg === "--release-lock") args.releaseLock = true;
    else if (arg === "--clear-failure") args.clearFailure = true;
    else if (arg.startsWith("--reason=")) args.reason = arg.slice("--reason=".length).trim();
    else if (arg.startsWith("--actor=")) args.actor = arg.slice("--actor=".length).trim();
    else if (arg.startsWith("--only=")) {
      args.only = arg
        .slice("--only=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg.startsWith("--from=")) {
      args.from = arg.slice("--from=".length).trim();
    } else if (arg.startsWith("--")) {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }
  if (args.only && args.from) {
    throw new Error("--only and --from are mutually exclusive");
  }
  if (args.force && !args.only) {
    throw new Error("--force only makes sense with --only");
  }
  const actions = [
    args.status,
    args.releaseLock,
    args.clearFailure,
    args.maintenanceOn,
    args.maintenanceOff,
  ].filter(Boolean).length;
  if (actions > 1) throw new Error("Use one gate action flag at a time");
  if ((args.maintenanceOn || args.maintenanceOff || args.clearFailure) && !args.reason) {
    throw new Error("--reason=<text> is required for maintenance and failure-clear actions");
  }
  return args;
}

async function printStatus(db: Awaited<ReturnType<typeof connectDb>>) {
  const [gate, state, lock, markers] = await Promise.all([
    readWorldUpgradeGate(db),
    readUpgradeState(db),
    readUpgradeLock(db),
    migrationsRunCollection<MigrationMarker>(db)
      .find({})
      .project({ _id: 1, completedAt: 1 })
      .toArray(),
  ]);
  const special = new Set([UPGRADE_LOCK_ID, UPGRADE_STATE_ID, MAINTENANCE_STATE_ID]);
  const applied = new Set(
    markers.map((row) => row._id).filter((id) => typeof id === "string" && !special.has(id))
  );
  const pending = MIGRATIONS.filter((migration) => !applied.has(migration.id)).map(
    (migration) => migration.id
  );
  const output = {
    database: db.databaseName,
    gate,
    lock,
    maintenance: gate.maintenance ?? null,
    upgradeState: state,
    registeredMigrations: MIGRATIONS.length,
    appliedMarkers: applied.size,
    pendingMigrations: pending,
  };
  console.log(JSON.stringify(output, null, 2));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const actor = args.actor ?? userInfo().username ?? "operator";
  const selection = args.only
    ? `only:${args.only.join(",")}`
    : args.from
      ? `from:${args.from}`
      : "all";

  // Rollback entries are OUT of the automatic deploy chain by construction: a
  // plants→capital rollback is an explicit human act, never something a deploy
  // performs. They are only reachable when named explicitly with `--only`, so
  // the candidate list is widened for that case and that case alone. HELD
  // entries are out of the deploy chain for the same reason.
  const candidates = args.only
    ? [...MIGRATIONS, ...ROLLBACK_MIGRATIONS, ...HELD_MIGRATIONS]
    : MIGRATIONS;

  const db = await connectDb();
  try {
    if (args.status) {
      await printStatus(db);
      return;
    }
    if (args.maintenanceOn) {
      const doc = await setWorldMaintenanceMode(db, {
        enabled: true,
        reason: args.reason ?? null,
        actor,
      });
      console.log(JSON.stringify({ action: "maintenance-on", maintenance: doc }, null, 2));
      return;
    }
    if (args.maintenanceOff) {
      const doc = await setWorldMaintenanceMode(db, {
        enabled: false,
        reason: args.reason ?? null,
        actor,
      });
      console.log(JSON.stringify({ action: "maintenance-off", maintenance: doc }, null, 2));
      return;
    }
    if (args.releaseLock) {
      const result = await forceReleaseUpgradeLock(db, { actor });
      console.log(JSON.stringify({ action: "release-lock", ...result }, null, 2));
      return;
    }
    if (args.clearFailure) {
      const result = await clearUpgradeFailure(db, {
        reason: args.reason!,
        actor,
      });
      console.log(
        JSON.stringify(
          {
            action: "clear-failure",
            cleared: result.cleared,
            failureClearedBy: result.state?.failureClearedBy ?? null,
            lastFailure: result.state?.lastFailure ?? null,
          },
          null,
          2
        )
      );
      return;
    }

    console.log(
      `[migrate] mode=${args.dryRun ? "dry-run" : "apply"} selected=${selection} ` +
        `registry=${MIGRATIONS.length}`
    );
    const summary = await runMigrations(db, {
      migrations: candidates,
      dryRun: args.dryRun,
      only: args.only,
      from: args.from,
      force: args.force,
      ownerId: actor,
      recoverInterrupted: args.recoverInterrupted,
      recoverFailed: args.recoverFailed,
    });

    console.log("\n=== summary ===");
    console.log(`mode: ${summary.dryRun ? "dry-run" : "apply"}`);
    console.log(`ran: ${summary.ranIds.length} (${summary.ranIds.join(", ") || "none"})`);
    console.log(
      `skipped (marker present): ${summary.skippedIds.length} (${summary.skippedIds.join(", ") || "none"})`
    );
    for (const id of summary.ranIds) {
      const r = summary.results[id];
      const parts: string[] = [];
      if (r.documentsScanned != null) parts.push(`scanned=${r.documentsScanned}`);
      if (r.documentsUpdated != null) parts.push(`updated=${r.documentsUpdated}`);
      if (r.documentsInserted != null) parts.push(`inserted=${r.documentsInserted}`);
      if (r.documentsDeleted != null) parts.push(`deleted=${r.documentsDeleted}`);
      console.log(`  ${id}${parts.length ? ` — ${parts.join(", ")}` : ""}`);
      for (const note of r.notes ?? []) console.log(`    · ${note}`);
    }
  } finally {
    await closeDb();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
  process.exitCode = 1;
});
