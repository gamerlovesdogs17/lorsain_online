import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { performOrganizingAction } from "@lorsain/db/services/political-organizing-authoritative";

const Body = z.object({
  actionId: z.enum([
    "constituency_outreach",
    "party_organizing",
    "policy_advocacy",
    "ally_support",
  ]),
  allyPoliticianId: z.string().uuid().optional(),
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

  const result = await performOrganizingAction(getDb(), {
    accountId: account.id,
    politicianId: me.id,
    actionId: parsed.data.actionId,
    allyPoliticianId: parsed.data.allyPoliticianId ?? null,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    actionId: result.actionId,
    standing: result.standing,
    recognitionScore: result.recognitionScore,
    remainingActions: result.remainingActions,
  });
}
