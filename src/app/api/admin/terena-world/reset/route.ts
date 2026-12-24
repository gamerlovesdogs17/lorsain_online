import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, handleRouteError } from "@/lib/api/errors";
import { parseJsonBody } from "@/lib/api/validate";
import { requireAdmin } from "@/lib/api/requireAdmin";
import { getDb } from "@/lib/mongodb";
import { resolveStaffRole } from "@/lib/staff/rules";
import { resetTerenaNativeWorld } from "@/lib/admin/terenaNativeReset";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const nativeResetSchema = z.object({
  confirmation: z.string().trim().min(1).max(80),
  backupId: z.string().trim().min(1).max(160),
  retainPlayerAccounts: z.boolean(),
});

// POST /api/admin/terena-world/reset — initialize the native Terena 2028 world.
// Auth: requireAdmin, administrators only. Requires a verified backup and typed confirmation.
async function handlePOST(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;
    if (resolveStaffRole(auth.admin) !== "admin") return errorResponse(403, "Forbidden");
    const parsed = await parseJsonBody(request, nativeResetSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const outcome = await resetTerenaNativeWorld(db, {
      adminUsername: auth.admin.username,
      retainPlayerAccounts: parsed.data.retainPlayerAccounts,
      confirmation: parsed.data.confirmation,
      backupId: parsed.data.backupId,
    });
    return NextResponse.json(outcome.body, { status: outcome.status });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
