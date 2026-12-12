import { NextResponse } from "next/server";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { z } from "zod";
import { auditLog, partyFactions, partyMemberships } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";

const Body = z.object({
  factionId: z.string().uuid(),
});

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const suspended = rejectIfSuspended(account);
  if (suspended) return suspended;
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No politician" }, { status: 403 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });

  const db = getDb();
  const faction = await db
    .select()
    .from(partyFactions)
    .where(eq(partyFactions.id, parsed.data.factionId))
    .limit(1);
  if (!faction[0]) return NextResponse.json({ error: "Faction not found" }, { status: 404 });

  const mem = await db
    .select()
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.politicianId, me.id),
        eq(partyMemberships.partyId, faction[0].partyId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);
  if (!mem[0]) {
    return NextResponse.json({ error: "Join the party before choosing a faction" }, { status: 403 });
  }

  await db
    .update(partyMemberships)
    .set({ factionId: faction[0].id })
    .where(eq(partyMemberships.id, mem[0].id));

  await db.insert(auditLog).values({
    eventType: "faction_joined",
    actorAccountId: account.id,
    targetEntity: "party_faction",
    targetId: faction[0].id,
    payload: { politicianId: me.id },
  });

  return NextResponse.json({ ok: true, factionId: faction[0].id });
}
