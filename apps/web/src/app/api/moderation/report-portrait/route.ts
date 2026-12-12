import { NextResponse } from "next/server";
import { and, eq } from "@lorsain/db/drizzle";
import {
  contentReports,
  CONTENT_REPORT_CATEGORIES,
  portraitVariants,
  politicians,
  auditLog,
} from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";

const rate = new Map<string, number[]>();

function allowReport(accountId: string) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const stamps = (rate.get(accountId) ?? []).filter((t) => now - t < windowMs);
  if (stamps.length >= 10) {
    rate.set(accountId, stamps);
    return false;
  }
  stamps.push(now);
  rate.set(accountId, stamps);
  return true;
}

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (!allowReport(account.id)) {
    return NextResponse.json({ error: "Report rate limit exceeded" }, { status: 429 });
  }

  let body: { politicianId?: string; category?: string; details?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const politicianId = body.politicianId ?? "";
  const category = body.category ?? "";
  if (!politicianId || !(CONTENT_REPORT_CATEGORIES as readonly string[]).includes(category)) {
    return NextResponse.json({ error: "Invalid report" }, { status: 400 });
  }

  const db = getDb();
  const pol = await db.select().from(politicians).where(eq(politicians.id, politicianId)).limit(1);
  if (!pol[0] || pol[0].isNpc || !pol[0].portraitKey) {
    return NextResponse.json({ error: "No reportable portrait" }, { status: 400 });
  }

  const variant = await db
    .select()
    .from(portraitVariants)
    .where(
      and(
        eq(portraitVariants.politicianId, politicianId),
        eq(portraitVariants.isActive, true),
        eq(portraitVariants.variant, "200w"),
      ),
    )
    .limit(1);

  await db.insert(contentReports).values({
    reporterAccountId: account.id,
    targetType: "portrait",
    targetPoliticianId: politicianId,
    targetPortraitVariantId: variant[0]?.id ?? null,
    category,
    details: body.details?.slice(0, 500) ?? null,
  });

  await db.insert(auditLog).values({
    eventType: "portrait_reported",
    actorAccountId: account.id,
    targetEntity: "politician",
    targetId: politicianId,
    payload: { category },
  });

  return NextResponse.json({ ok: true }, { status: 201 });
}
