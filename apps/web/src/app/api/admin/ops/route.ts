import { NextResponse } from "next/server";
import { findAccountsByQuery, loadAdminOpsSnapshot } from "@lorsain/db/services/admin-ops";
import { requireAdminRequest, adminFail } from "@/lib/admin-api";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const gate = await requireAdminRequest();
  if (!gate.ok) return gate.response;
  try {
    const url = new URL(request.url);
    const q = url.searchParams.get("q");
    if (q != null && q.trim()) {
      const accounts = await findAccountsByQuery(getDb(), gate.actor, q);
      return NextResponse.json({ accounts });
    }
    const snapshot = await loadAdminOpsSnapshot(getDb(), gate.actor);
    return NextResponse.json(snapshot);
  } catch (err) {
    return adminFail(err);
  }
}
