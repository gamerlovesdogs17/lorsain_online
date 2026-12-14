import { NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { runCampaignAction } from "@/lib/elections";

const Body = z.object({
  action: z.enum([
    "canvass",
    "rally",
    "advertise",
    "fundraise",
    "issue_position",
    "endorse_peer",
    "regional_tour",
  ]),
  geoScope: z.enum(["home", "regional", "broad"]).optional(),
  blocArchetype: z.string().max(80).optional(),
  idempotencyKey: z.string().uuid().optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (!account.emailVerified) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });

  const result = await runCampaignAction({
    electionId: id,
    politicianId: me.id,
    action: parsed.data.action,
    geoScope: parsed.data.geoScope,
    blocArchetype: parsed.data.blocArchetype,
    idempotencyKey: parsed.data.idempotencyKey ?? randomUUID(),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json(result);
}
