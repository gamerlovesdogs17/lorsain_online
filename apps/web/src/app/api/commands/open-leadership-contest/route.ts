import { NextResponse } from "next/server";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { z } from "zod";
import { auditLog, partyLeadershipContests, partyMemberships } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { requirePartyPermission } from "@/lib/party-authz";
import { getDb } from "@/lib/db";
import { addRealDaysIso } from "@lorsain/sim-core";

const Body = z.object({
  partyId: z.string().uuid(),
  reason: z.enum(["vacancy", "challenge", "resignation"]).default("vacancy"),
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

  const db = getDb();
  const leaders = await db
    .select()
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.partyId, parsed.data.partyId),
        eq(partyMemberships.role, "leader"),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);

  // Vacancy: any member may open if no leader; otherwise need call_leadership_election
  if (leaders[0] && parsed.data.reason !== "vacancy") {
    const perm = await requirePartyPermission(me.id, parsed.data.partyId, "call_leadership_election");
    if (!perm.ok) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  } else if (!leaders[0]) {
    const mem = await db
      .select()
      .from(partyMemberships)
      .where(
        and(
          eq(partyMemberships.partyId, parsed.data.partyId),
          eq(partyMemberships.politicianId, me.id),
          isNull(partyMemberships.leftAt),
        ),
      )
      .limit(1);
    if (!mem[0]) return NextResponse.json({ error: "Not a member" }, { status: 403 });
  } else if (parsed.data.reason === "vacancy" && leaders[0]) {
    return NextResponse.json({ error: "Leadership is not vacant" }, { status: 400 });
  }

  const open = await db
    .select()
    .from(partyLeadershipContests)
    .where(
      and(eq(partyLeadershipContests.partyId, parsed.data.partyId), eq(partyLeadershipContests.status, "open")),
    )
    .limit(1);
  if (open[0]) return NextResponse.json({ error: "Contest already open" }, { status: 409 });

  const inserted = await db
    .insert(partyLeadershipContests)
    .values({
      partyId: parsed.data.partyId,
      reason: parsed.data.reason,
      closesAt: new Date(addRealDaysIso(new Date(), 3)),
      status: "open",
    })
    .returning({ id: partyLeadershipContests.id });

  await db.insert(auditLog).values({
    eventType: "leadership_contest_opened",
    actorAccountId: account.id,
    targetEntity: "party",
    targetId: parsed.data.partyId,
    payload: { contestId: inserted[0]?.id, reason: parsed.data.reason },
  });

  return NextResponse.json(
    {
      ok: true,
      contestId: inserted[0]?.id,
      note: "Contest prepared. Balloting remains blocked while the world is paused or awaiting launch.",
    },
    { status: 201 },
  );
}
