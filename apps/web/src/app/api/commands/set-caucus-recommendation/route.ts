import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { setCaucusLegislativeRecommendation } from "@lorsain/db/services/caucus-activity-authoritative";

const Body = z.object({
  factionId: z.string().uuid(),
  billId: z.string().uuid().nullable().optional(),
  stance: z.enum(["support", "oppose", "watch"]),
  note: z.string().trim().max(160).optional(),
});

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const suspended = rejectIfSuspended(account);
  if (suspended) return suspended;
  if (!account.emailVerified) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });

  const result = await setCaucusLegislativeRecommendation(getDb(), {
    accountId: account.id,
    politicianId: me.id,
    factionId: parsed.data.factionId,
    billId: parsed.data.billId ?? null,
    stance: parsed.data.stance,
    note: parsed.data.note ?? null,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ ok: true, recommendation: result.recommendation });
}
