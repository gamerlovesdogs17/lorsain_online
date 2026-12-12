import { NextResponse } from "next/server";
import { and, eq } from "@lorsain/db/drizzle";
import { portraitVariants, politicians } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";
import { requireOwnedPolitician } from "@/lib/portraits/ownership";

export async function POST(request: Request) {
  let account;
  try {
    account = await getCurrentAccount();
  } catch {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;

  let body: { politicianId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const politicianId = body.politicianId ?? "";
  const owned = await requireOwnedPolitician(account.id, politicianId);
  if (!owned) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const db = getDb();
  await db
    .update(portraitVariants)
    .set({ isActive: false })
    .where(and(eq(portraitVariants.politicianId, politicianId), eq(portraitVariants.isActive, true)));
  await db
    .update(politicians)
    .set({ portraitKey: null, updatedAt: new Date() })
    .where(eq(politicians.id, politicianId));

  return NextResponse.json({ ok: true });
}
