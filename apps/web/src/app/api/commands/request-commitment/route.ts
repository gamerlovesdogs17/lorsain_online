import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { requestPoliticalCommitment } from "@lorsain/db/services/political-commitments";

const Body = z.object({
  npcPoliticianId: z.string().uuid(),
  context: z.enum(["legislative", "leadership", "campaign", "organizational", "policy"]),
  subjectRef: z.string().max(120).optional(),
  electionId: z.string().uuid().optional(),
  billId: z.string().uuid().optional(),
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

  const result = await requestPoliticalCommitment(getDb(), {
    humanPoliticianId: me.id,
    npcPoliticianId: parsed.data.npcPoliticianId,
    accountId: account.id,
    context: parsed.data.context,
    subjectRef: parsed.data.subjectRef ?? null,
    electionId: parsed.data.electionId ?? null,
    billId: parsed.data.billId ?? null,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    accepted: result.accepted,
    message: result.publicReason,
  });
}
