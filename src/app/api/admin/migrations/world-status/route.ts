import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/mongodb";
import { withAdminRoute } from "@/lib/api/withAdminAuth";
import { errorResponse } from "@/lib/api/errors";
import { parseJsonBody } from "@/lib/api/validate";
import { createAdminLog } from "@/lib/adminLog";
import { migrationsRunCollection } from "@/lib/db/repositories/migrationsRun";
import { MIGRATIONS } from "@/lib/migrations/registry";
import type { MigrationMarker } from "@/lib/migrations/types";
import {
  clearUpgradeFailure,
  readWorldUpgradeGate,
  setWorldMaintenanceMode,
  UPGRADE_LOCK_ID,
  UPGRADE_STATE_ID,
  MAINTENANCE_STATE_ID,
  WORLD_SCHEMA_VERSION,
} from "@/lib/migrations/upgradeGate";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const SPECIAL_IDS = new Set([UPGRADE_LOCK_ID, UPGRADE_STATE_ID, MAINTENANCE_STATE_ID]);

const actionSchema = z.object({
  action: z.enum(["maintenance-on", "maintenance-off", "clear-failure"]),
  reason: z.string().trim().min(3).max(300),
});

async function worldStatus(db: Awaited<ReturnType<typeof getDb>>) {
  const [gate, markers] = await Promise.all([
    readWorldUpgradeGate(db),
    migrationsRunCollection<MigrationMarker>(db).find({}).toArray(),
  ]);
  const applied = markers.filter(
    (row) => typeof row._id === "string" && !SPECIAL_IDS.has(row._id) && !row._id.startsWith("__")
  );
  const appliedIds = new Set(applied.map((row) => row._id));
  const pendingIds = MIGRATIONS.filter((migration) => !appliedIds.has(migration.id)).map(
    (migration) => migration.id
  );
  const recent = [...applied]
    .sort((a, b) => {
      const at = a.completedAt ? new Date(a.completedAt).getTime() : 0;
      const bt = b.completedAt ? new Date(b.completedAt).getTime() : 0;
      return bt - at;
    })
    .slice(0, 25)
    .map((row) => ({
      id: row._id,
      completedAt: row.completedAt ? new Date(row.completedAt).toISOString() : null,
      notes: row.result?.notes?.slice(0, 4) ?? [],
    }));
  return {
    gate,
    lock: gate.lock ?? null,
    maintenance: gate.maintenance ?? null,
    schema: {
      world: gate.state?.worldSchemaVersion ?? null,
      supported: WORLD_SCHEMA_VERSION,
    },
    migrations: {
      registered: MIGRATIONS.length,
      applied: applied.length,
      pendingIds,
      totalPending: pendingIds.length,
      recent,
    },
    generatedAt: new Date().toISOString(),
  };
}

// GET /api/admin/migrations/world-status — persistent-world upgrade gate and registry status.
// Auth: requireAdmin (junior_dev reads allowed by requireAdmin)
export const GET = withAdminRoute(async () => {
  const db = await getDb();
  return NextResponse.json(await worldStatus(db));
});

// POST /api/admin/migrations/world-status — maintenance window and failure-journal recovery.
// Auth: requireAdmin (write denied for junior_dev)
const handlePOST = withAdminRoute(async (auth, request: Request) => {
  const parsed = await parseJsonBody(request, actionSchema);
  if (!parsed.success) return errorResponse(parsed.status, parsed.error);
  const { action, reason } = parsed.data;
  const actor = auth.admin.username;
  const db = await getDb();

  if (action === "maintenance-on" || action === "maintenance-off") {
    const enabled = action === "maintenance-on";
    await setWorldMaintenanceMode(db, { enabled, reason, actor });
    await createAdminLog({
      category: "system",
      action: enabled ? "world_maintenance_enabled" : "world_maintenance_disabled",
      username: actor,
      adminUsername: actor,
      details: enabled
        ? `World turn gate placed in maintenance mode: ${reason}`
        : `World turn gate maintenance ended: ${reason}`,
    });
  } else {
    const result = await clearUpgradeFailure(db, { reason, actor });
    if (!result.cleared) {
      return errorResponse(409, "There is no failed upgrade journal entry to clear.");
    }
    await createAdminLog({
      category: "system",
      action: "world_upgrade_failure_cleared",
      username: actor,
      adminUsername: actor,
      details: `Upgrade failure cleared after manual recovery: ${reason}`,
    });
  }

  return NextResponse.json({ success: true, ...(await worldStatus(db)) });
});

export const POST = withWorldMutationRoute(handlePOST);
