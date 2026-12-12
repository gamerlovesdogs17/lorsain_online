import { NextResponse } from "next/server";
import { z } from "zod";
import { auditLog, notifications, politicalStatements, partyMemberships } from "@lorsain/db/schema";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { requirePartyPermission } from "@/lib/party-authz";
import { getDb } from "@/lib/db";
import { WORLD_CONFIG } from "@lorsain/content/world-config";

const Body = z.object({
  body: z.string().trim().min(1).max(2000),
  audience: z.enum(["public", "party", "government"]).default("public"),
  partyId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (!account.emailVerified) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  if (parsed.data.body.length > WORLD_CONFIG.communication.maxMessageBodyChars) {
    return NextResponse.json({ error: "Statement too long" }, { status: 400 });
  }

  let partyId: string | null = parsed.data.partyId ?? null;
  if (parsed.data.audience === "party") {
    if (!partyId) {
      const mem = await getDb()
        .select()
        .from(partyMemberships)
        .where(and(eq(partyMemberships.politicianId, me.id), isNull(partyMemberships.leftAt)))
        .limit(1);
      partyId = mem[0]?.partyId ?? null;
    }
    if (!partyId) return NextResponse.json({ error: "Not in a party" }, { status: 400 });
    const perm = await requirePartyPermission(me.id, partyId, "issue_party_comms");
    if (!perm.ok) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = getDb();
  const row = await db
    .insert(politicalStatements)
    .values({
      authorPoliticianId: me.id,
      partyId,
      audience: parsed.data.audience,
      body: parsed.data.body,
      moderationStatus: "approved",
    })
    .returning({ id: politicalStatements.id });

  await db.insert(auditLog).values({
    eventType: "statement_published",
    actorAccountId: account.id,
    targetEntity: "statement",
    targetId: row[0]?.id,
    payload: { audience: parsed.data.audience, author: me.fullName },
  });

  await db.insert(notifications).values({
    accountId: account.id,
    type: "statement_published",
    payload: { statementId: row[0]?.id, audience: parsed.data.audience },
  });

  return NextResponse.json({ ok: true, id: row[0]?.id }, { status: 201 });
}
