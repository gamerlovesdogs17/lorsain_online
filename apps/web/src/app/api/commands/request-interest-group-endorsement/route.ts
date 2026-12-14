import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { requestInterestGroupEndorsement } from "@lorsain/db/services/interest-group-runtime-authoritative";
import { INTEREST_GROUPS } from "@lorsain/sim-core";

const Body = z.object({
  groupId: z.string().min(1).max(64),
  electionId: z.string().uuid().optional(),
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

  if (!INTEREST_GROUPS.some((g) => g.id === parsed.data.groupId)) {
    return NextResponse.json({ error: "Unknown interest group" }, { status: 400 });
  }

  const result = await requestInterestGroupEndorsement(getDb(), {
    accountId: account.id,
    politicianId: me.id,
    groupId: parsed.data.groupId,
    electionId: parsed.data.electionId ?? null,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    accepted: result.accepted,
    reason: result.reason,
    alignment: result.alignment,
    intensityBonus: result.intensityBonus,
    message: result.accepted
      ? "The organisation endorsed you."
      : result.reason === "already_recorded"
        ? "A prior decision already stands."
        : "The organisation declined for now.",
  });
}
