import { NextResponse } from "next/server";
import { ModerationError, fileReport } from "@lorsain/db/services/moderation";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;

  let body: {
    targetType?: string;
    category?: string;
    details?: string;
    targetPoliticianId?: string;
    targetPortraitVariantId?: string;
    targetContentId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.targetType || !body.category) {
    return NextResponse.json({ error: "targetType and category required" }, { status: 400 });
  }

  try {
    const report = await fileReport(getDb(), {
      reporterAccountId: account.id,
      targetType: body.targetType,
      category: body.category,
      details: body.details,
      targetPoliticianId: body.targetPoliticianId,
      targetPortraitVariantId: body.targetPortraitVariantId,
      targetContentId: body.targetContentId,
    });
    return NextResponse.json({ ok: true, report }, { status: 201 });
  } catch (err) {
    if (err instanceof ModerationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
