import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, handleRouteError } from "@/lib/api/errors";
import { parseJsonBody } from "@/lib/api/validate";
import { requireAdmin } from "@/lib/api/requireAdmin";
import { getDb } from "@/lib/mongodb";
import { changeAdministrator } from "@/lib/staff/adminRoleManagement";
import { resolveStaffRole } from "@/lib/staff/rules";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

const revokeAdminSchema = z.object({
  userId: z.string().regex(/^[a-f0-9]{24}$/i),
  username: z.string().trim().min(1).max(64),
  email: z.string().trim().email().max(254),
  confirmation: z.string().trim().min(1).max(80),
});

// POST /api/admin/administrators/revoke — Remove administrator access from an account.
// Auth: requireAdmin, administrators only.
async function handlePOST(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;
    if (resolveStaffRole(auth.admin) !== "admin") return errorResponse(403, "Forbidden");
    const parsed = await parseJsonBody(request, revokeAdminSchema);
    if (!parsed.success) return errorResponse(parsed.status, parsed.error);
    const db = await getDb();
    const outcome = await changeAdministrator(db, {
      actor: {
        userId: auth.admin.userId,
        username: auth.admin.username,
        role: auth.admin.role,
        isAdmin: auth.admin.isAdmin,
      },
      action: "revoke",
      ...parsed.data,
    });
    return NextResponse.json(outcome.body, { status: outcome.status });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
