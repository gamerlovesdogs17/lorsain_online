import { NextResponse } from "next/server";
import { and, eq } from "@lorsain/db/drizzle";
import {
  contentReports,
  portraitVariants,
  politicians,
  auditLog,
} from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";
import { getObjectStorage } from "@/lib/storage";

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (account.role !== "moderator" && account.role !== "admin" && account.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: { reportId?: string; action?: "dismiss" | "remove_portrait"; note?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const reportId = body.reportId ?? "";
  const action = body.action;
  if (!reportId || (action !== "dismiss" && action !== "remove_portrait")) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const db = getDb();
  const reports = await db.select().from(contentReports).where(eq(contentReports.id, reportId)).limit(1);
  const report = reports[0];
  if (!report || report.status !== "open") {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  if (action === "remove_portrait" && report.targetPoliticianId) {
    const variants = await db
      .select()
      .from(portraitVariants)
      .where(
        and(
          eq(portraitVariants.politicianId, report.targetPoliticianId),
          eq(portraitVariants.isActive, true),
        ),
      );

    // Deactivate + mark rejected so asset route can deny
    for (const v of variants) {
      await db
        .update(portraitVariants)
        .set({
          isActive: false,
          moderationStatus: "rejected",
          moderationNote: body.note ?? "Removed by moderator",
        })
        .where(eq(portraitVariants.id, v.id));
    }

    await db
      .update(politicians)
      .set({ portraitKey: null, updatedAt: new Date() })
      .where(eq(politicians.id, report.targetPoliticianId));

    // Best-effort delete from storage (prevent continued delivery via FS)
    const storage = getObjectStorage();
    await storage.deleteMany(variants.map((v) => v.storageKey)).catch(() => undefined);
  }

  await db
    .update(contentReports)
    .set({
      status: action === "dismiss" ? "dismissed" : "actioned",
      resolvedAt: new Date(),
      resolverAccountId: account.id,
      resolutionNote: body.note ?? null,
    })
    .where(eq(contentReports.id, reportId));

  await db.insert(auditLog).values({
    eventType: action === "dismiss" ? "report_dismissed" : "portrait_removed_by_moderation",
    actorAccountId: account.id,
    targetEntity: "content_report",
    targetId: reportId,
    payload: {
      politicianId: report.targetPoliticianId,
      note: body.note ?? null,
    },
  });

  return NextResponse.json({ ok: true });
}
