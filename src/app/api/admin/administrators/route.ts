import { NextResponse } from "next/server";
import { handleRouteError } from "@/lib/api/errors";
import { getDb } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/api/requireAdmin";
import { listAdministrators, lookupAdminCandidates } from "@/lib/staff/adminRoleManagement";

// GET /api/admin/administrators — list administrators, or search accounts with ?lookup=
// Auth: requireAdmin
export async function GET(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;
    const db = await getDb();
    const lookup = new URL(request.url).searchParams.get("lookup");
    if (lookup !== null) {
      return NextResponse.json({ accounts: await lookupAdminCandidates(db, lookup) });
    }
    return NextResponse.json({ administrators: await listAdministrators(db) });
  } catch (error) {
    return handleRouteError(error);
  }
}
