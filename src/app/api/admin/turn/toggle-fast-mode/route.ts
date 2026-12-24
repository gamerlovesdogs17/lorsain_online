import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api/requireAdmin";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { toggleFastMode } from "@/lib/turnSystem";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

// POST /api/admin/turn/toggle-fast-mode — Toggles fast mode (30-minute turn cycles).
// Auth: requireAdmin
// Errors: 403
async function handlePOST() {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const result = await toggleFastMode();

    if (!result.success) {
      return errorResponse(500, result.message);
    }

    return NextResponse.json({
      success: true,
      message: result.message,
      fastMode: result.fastMode,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const POST = withWorldMutationRoute(handlePOST);
