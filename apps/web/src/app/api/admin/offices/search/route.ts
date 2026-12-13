import { NextResponse } from "next/server";
import { AdminDeniedError, isAdminRole } from "@lorsain/db/services/admin";
import { searchPoliticiansForOfficeAdmin } from "@lorsain/db/services/admin-office-management";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";

export async function GET(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdminRole(account.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const q = new URL(request.url).searchParams.get("q") ?? "";
  try {
    const rows = await searchPoliticiansForOfficeAdmin(getDb(), { q });
    return NextResponse.json({ results: rows });
  } catch (err) {
    if (err instanceof AdminDeniedError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    console.error("admin office search failed", err);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
