import { NextResponse } from "next/server";
import { z } from "zod";
import { CONTENT_REPORT_CATEGORIES, auditLog, contentReports } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";

const Body = z.object({
  targetType: z.enum(["message", "statement", "bio", "portrait"]),
  targetPoliticianId: z.string().uuid().optional(),
  targetId: z.string().uuid().optional(),
  category: z.enum(CONTENT_REPORT_CATEGORIES),
  details: z.string().trim().max(1000).optional(),
});

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (!account.emailVerified) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });

  const db = getDb();
  const row = await db
    .insert(contentReports)
    .values({
      reporterAccountId: account.id,
      targetType: parsed.data.targetType,
      targetPoliticianId: parsed.data.targetPoliticianId ?? null,
      category: parsed.data.category,
      details: parsed.data.details
        ? `${parsed.data.details}${parsed.data.targetId ? ` [ref:${parsed.data.targetId}]` : ""}`
        : parsed.data.targetId
          ? `ref:${parsed.data.targetId}`
          : null,
      status: "open",
    })
    .returning({ id: contentReports.id });

  await db.insert(auditLog).values({
    eventType: "content_reported",
    actorAccountId: account.id,
    targetEntity: parsed.data.targetType,
    targetId: parsed.data.targetId ?? parsed.data.targetPoliticianId ?? null,
    payload: { reportId: row[0]?.id, category: parsed.data.category },
  });

  return NextResponse.json({ ok: true, id: row[0]?.id }, { status: 201 });
}
