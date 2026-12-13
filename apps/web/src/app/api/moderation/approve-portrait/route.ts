import { NextResponse } from "next/server";
import { and, eq } from "@lorsain/db/drizzle";
import { auditLog, portraitVariants, politicians } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";

/** Moderator/admin: approve a pending portrait so it becomes publicly deliverable. */
export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (account.role !== "moderator" && account.role !== "admin" && account.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: { politicianId?: string; note?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const politicianId = body.politicianId ?? "";
  if (!politicianId) return NextResponse.json({ error: "politicianId required" }, { status: 400 });

  const db = getDb();
  const pol = await db.select().from(politicians).where(eq(politicians.id, politicianId)).limit(1);
  if (!pol[0]?.portraitKey) {
    return NextResponse.json({ error: "No portrait to approve" }, { status: 404 });
  }

  // Retire previously approved public art, then promote the active pending set.
  await db
    .update(portraitVariants)
    .set({ isActive: false })
    .where(
      and(
        eq(portraitVariants.politicianId, politicianId),
        eq(portraitVariants.isActive, true),
        eq(portraitVariants.moderationStatus, "approved"),
      ),
    );

  await db
    .update(portraitVariants)
    .set({
      moderationStatus: "approved",
      moderationNote: body.note ?? "Approved by moderator",
      isActive: true,
    })
    .where(
      and(
        eq(portraitVariants.politicianId, politicianId),
        eq(portraitVariants.isActive, true),
        eq(portraitVariants.moderationStatus, "pending"),
      ),
    );

  await db.insert(auditLog).values({
    eventType: "portrait_approved",
    actorAccountId: account.id,
    targetEntity: "politician",
    targetId: politicianId,
    payload: { note: body.note ?? null },
  });

  return NextResponse.json({ ok: true });
}
