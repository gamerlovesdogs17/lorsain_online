import { NextResponse } from "next/server";
import { handleRouteError } from "@/lib/api/errors";
import { requireAdmin } from "@/lib/api/requireAdmin";
import { getDb } from "@/lib/mongodb";
import { inspectTerenaWorld } from "@/lib/admin/terenaNativeReset";

// GET /api/admin/terena-world — inspect the selected world, native offices and reset guards.
// Auth: requireAdmin
export async function GET() {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;
    const db = await getDb();
    return NextResponse.json(await inspectTerenaWorld(db));
  } catch (error) {
    return handleRouteError(error);
  }
}
