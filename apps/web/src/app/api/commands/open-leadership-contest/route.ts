import { NextResponse } from "next/server";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { z } from "zod";
import { auditLog, parties, partyLeadershipContests, partyMemberships } from "@lorsain/db/schema";
import {
  formatCooldownRemaining,
  membersMayChallengeLeadershipByCanonId,
} from "@lorsain/content/leadership-challenge";
import {
  getMemberChallengeCooldownStatus,
  startMemberChallengeCooldown,
} from "@lorsain/db/services/leadership-challenge-cooldown";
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
  const partyRows = await db
    .select({ id: parties.id, canonId: parties.canonId, name: parties.name })
    .from(parties)
    .where(eq(parties.id, parsed.data.partyId))
    .limit(1);
  const party = partyRows[0];
  if (!party) return NextResponse.json({ error: "Party not found" }, { status: 404 });

  const membership = await db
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
  if (!membership[0]) {
    return NextResponse.json(
      { error: "You must be a party member to open a leadership contest." },
      { status: 403 },
    );
  }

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

  const reason = parsed.data.reason;
  const hasLeader = Boolean(leaders[0]);
  const memberChallengeAllowed = membersMayChallengeLeadershipByCanonId(party.canonId);
  let usedMemberChallengePath = false;

  if (reason === "vacancy") {
    if (hasLeader) {
      return NextResponse.json(
        {
          error:
            "Leadership is not vacant. Use a leadership challenge if your party's rules allow members to contest the incumbent.",
        },
        { status: 400 },
      );
    }
  } else if (reason === "challenge" || reason === "resignation") {
    if (!hasLeader && reason === "challenge") {
      return NextResponse.json(
        { error: "There is no sitting leader to challenge. Open a vacancy contest instead." },
        { status: 400 },
      );
    }

    const hasCallPerm = (
      await requirePartyPermission(me.id, parsed.data.partyId, "call_leadership_election")
    ).ok;

    if (reason === "challenge" && memberChallengeAllowed && !hasCallPerm) {
      usedMemberChallengePath = true;
      const cd = await getMemberChallengeCooldownStatus(db, parsed.data.partyId);
      if (cd.blocked) {
        return NextResponse.json(
          {
            error: `A member leadership challenge is on cooldown. About ${formatCooldownRemaining(cd.remainingMs)} remaining (paused time does not count).`,
            remainingMs: cd.remainingMs,
            cooldownHours: cd.hoursConfigured,
          },
          { status: 429 },
        );
      }
    } else if (!hasCallPerm) {
      return NextResponse.json(
        {
          error:
            "Only the sitting leader (or an authorized officer) can call a leadership election for this party. If leadership is vacant, open a vacancy contest instead.",
        },
        { status: 403 },
      );
    }
  }

  const open = await db
    .select()
    .from(partyLeadershipContests)
    .where(
      and(eq(partyLeadershipContests.partyId, parsed.data.partyId), eq(partyLeadershipContests.status, "open")),
    )
    .limit(1);
  if (open[0]) {
    return NextResponse.json(
      { error: "A leadership contest is already open for this party." },
      { status: 409 },
    );
  }

  const inserted = await db
    .insert(partyLeadershipContests)
    .values({
      partyId: parsed.data.partyId,
      reason,
      closesAt: new Date(addRealDaysIso(new Date(), 3)),
      status: "open",
    })
    .returning({ id: partyLeadershipContests.id });

  if (usedMemberChallengePath) {
    await startMemberChallengeCooldown(db, parsed.data.partyId);
  }

  await db.insert(auditLog).values({
    eventType: "leadership_contest_opened",
    actorAccountId: account.id,
    targetEntity: "party",
    targetId: parsed.data.partyId,
    payload: {
      contestId: inserted[0]?.id,
      reason,
      memberChallenge: usedMemberChallengePath,
      partyCanonId: party.canonId,
    },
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
