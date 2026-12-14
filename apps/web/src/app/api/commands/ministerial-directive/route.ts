import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { issueCatalogueMinisterialDirective } from "@lorsain/db/services/ministerial-directives-authoritative";

const Body = z.object({
  directiveId: z.enum([
    "welfare_adjustment",
    "labor_protection_shift",
    "climate_ambition_shift",
    "defense_posture",
    "housing_support_shift",
  ]),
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

  const result = await issueCatalogueMinisterialDirective(getDb(), {
    politicianId: me.id,
    accountId: account.id,
    directiveId: parsed.data.directiveId,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    message: result.publicReason,
    remainingActions: result.remainingActions,
    lever: result.lever,
    delta: result.delta,
  });
}
