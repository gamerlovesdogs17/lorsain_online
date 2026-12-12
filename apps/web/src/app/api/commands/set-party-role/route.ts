import { NextResponse } from "next/server";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { z } from "zod";
import { auditLog, partyMemberships } from "@lorsain/db/schema";
import { leadershipRoles } from "@lorsain/content/party-rules";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { requirePartyPermission } from "@/lib/party-authz";
import { getDb } from "@/lib/db";

const Body = z.object({
  partyId: z.string().uuid(),
  targetPoliticianId: z.string().uuid(),
  role: z.enum(["leader", "deputy", "whip", "spokesperson", "member"]),
});

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (!account.emailVerified) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const me = await getOwnedPolitician(account.id);
  if (!me) return NextResponse.json({ error: "No owned politician" }, { status: 403 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  if (!leadershipRoles().includes(parsed.data.role)) {
    return NextResponse.json({ error: "Invalid role" }, { status: 400 });
  }

  const perm =
    parsed.data.role === "member"
      ? await requirePartyPermission(me.id, parsed.data.partyId, "remove_officers")
      : await requirePartyPermission(me.id, parsed.data.partyId, "appoint_officers");
  if (!perm.ok) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // Leaders cannot be demoted by deputies  -  only leaders appoint leaders (political authority, limited)
  if (parsed.data.role === "leader" && perm.membership.role !== "leader") {
    return NextResponse.json({ error: "Only a leader may transfer leadership" }, { status: 403 });
  }

  const db = getDb();
  const target = await db
    .select()
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.politicianId, parsed.data.targetPoliticianId),
        eq(partyMemberships.partyId, parsed.data.partyId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);
  if (!target[0]) return NextResponse.json({ error: "Target not in party" }, { status: 404 });

  // If appointing a new leader, demote current leader to member
  if (parsed.data.role === "leader") {
    await db
      .update(partyMemberships)
      .set({ role: "member" })
      .where(
        and(
          eq(partyMemberships.partyId, parsed.data.partyId),
          eq(partyMemberships.role, "leader"),
          isNull(partyMemberships.leftAt),
        ),
      );
  }

  await db
    .update(partyMemberships)
    .set({ role: parsed.data.role })
    .where(eq(partyMemberships.id, target[0].id));

  await db.insert(auditLog).values({
    eventType: "party_role_changed",
    actorAccountId: account.id,
    targetEntity: "party",
    targetId: parsed.data.partyId,
    payload: {
      targetPoliticianId: parsed.data.targetPoliticianId,
      role: parsed.data.role,
    },
  });

  return NextResponse.json({ ok: true });
}
