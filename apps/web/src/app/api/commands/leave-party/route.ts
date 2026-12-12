import { NextResponse } from "next/server";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { LeavePartySchema } from "@lorsain/types";
import {
  accountOwnership,
  auditLog,
  partyLeadershipContests,
  partyMemberships,
  politicians,
} from "@lorsain/db/schema";
import { addRealDaysIso } from "@lorsain/sim-core";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (!account.emailVerified) {
    return NextResponse.json({ error: "Email verification required" }, { status: 403 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const parsed = LeavePartySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 400 });
  }

  const db = getDb();
  const owned = await db
    .select({ politicianId: politicians.id })
    .from(accountOwnership)
    .innerJoin(politicians, eq(accountOwnership.politicianId, politicians.id))
    .where(and(eq(accountOwnership.accountId, account.id), isNull(accountOwnership.releasedAt)))
    .limit(1);
  const pol = owned[0];
  if (!pol) return NextResponse.json({ error: "No owned politician" }, { status: 403 });

  const active = await db
    .select()
    .from(partyMemberships)
    .where(and(eq(partyMemberships.politicianId, pol.politicianId), isNull(partyMemberships.leftAt)))
    .limit(1);
  if (!active[0]) {
    return NextResponse.json({ error: "Not a party member" }, { status: 400 });
  }

  const wasLeader = active[0].role === "leader";
  await db
    .update(partyMemberships)
    .set({ leftAt: new Date(), role: wasLeader ? "member" : active[0].role })
    .where(eq(partyMemberships.id, active[0].id));

  // Inactive / departed leadership opens a vacancy contest (members may declare).
  if (wasLeader) {
    const open = await db
      .select({ id: partyLeadershipContests.id })
      .from(partyLeadershipContests)
      .where(
        and(
          eq(partyLeadershipContests.partyId, active[0].partyId),
          eq(partyLeadershipContests.status, "open"),
        ),
      )
      .limit(1);
    if (!open[0]) {
      await db.insert(partyLeadershipContests).values({
        partyId: active[0].partyId,
        reason: "resignation",
        status: "open",
        closesAt: new Date(addRealDaysIso(new Date(), 3)),
      });
    }
  }

  await db.insert(auditLog).values({
    eventType: "party_left",
    actorAccountId: account.id,
    targetEntity: "party",
    targetId: active[0].partyId,
    payload: {
      politicianId: pol.politicianId,
      becomeUnaffiliated: parsed.data.becomeUnaffiliated,
      priorRole: active[0].role,
      vacancyOpened: wasLeader,
    },
  });

  return NextResponse.json({ ok: true, unaffiliated: true, vacancyOpened: wasLeader });
}
