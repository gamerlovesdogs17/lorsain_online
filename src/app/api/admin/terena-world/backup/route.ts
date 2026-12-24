import { NextResponse } from "next/server";
import { errorResponse, handleRouteError } from "@/lib/api/errors";
import { requireAdmin } from "@/lib/api/requireAdmin";
import { getDb } from "@/lib/mongodb";
import { resolveStaffRole } from "@/lib/staff/rules";
import { createTerenaResetBackup } from "@/lib/admin/terenaNativeReset";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

// POST /api/admin/terena-world/backup — create and verify a full pre-reset backup.
// Auth: requireAdmin, administrators only.
async function handlePOST() {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;
    if (resolveStaffRole(auth.admin) !== "admin") return errorResponse(403, "Forbidden");
    const db = await getDb();
    const backup = await createTerenaResetBackup(db, auth.admin.username);
    return NextResponse.json({ success: true, backup });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
