import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { setPartyElectoralPriorities } from "@lorsain/db/services/party-priorities-authoritative";

const Body = z.object({
  partyId: z.string().uuid(),
  priorities: z
    .array(
      z.object({
        constituencyId: z.string().min(1).max(40),
        weight: z.number().min(0).max(1),
        note: z.string().max(120).optional(),
      }),
    )
    .max(12),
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

  const result = await setPartyElectoralPriorities(getDb(), {
    accountId: account.id,
    politicianId: me.id,
    partyId: parsed.data.partyId,
    priorities: parsed.data.priorities,
  });

  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, priorities: result.priorities });
}
