import { NextResponse } from "next/server";
import { isAdminRole } from "@lorsain/db/services/admin";
import {
  getPoliticianOfficeSnapshot,
  listVacantAssemblySeats,
} from "@lorsain/db/services/admin-office-management";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdminRole(account.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const db = getDb();
  const snapshot = await getPoliticianOfficeSnapshot(db, id);
  if (!snapshot) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const vacantSeats = await listVacantAssemblySeats(
    db,
    snapshot.politician.homeConstituencyId ?? undefined,
  );
  return NextResponse.json({ snapshot, vacantSeats });
}
