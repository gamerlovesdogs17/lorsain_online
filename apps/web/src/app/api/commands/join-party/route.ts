import { NextResponse } from "next/server";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { JoinPartySchema } from "@lorsain/types";
import {
  accountOwnership,
  auditLog,
  parties,
  partyFactions,
  partyMemberships,
  politicians,
} from "@lorsain/db/schema";
import { isJoinableParty } from "@lorsain/content/party-rules";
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = JoinPartySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", issues: parsed.error.flatten() }, { status: 400 });
  }

  const db = getDb();
  const owned = await db
    .select({ politicianId: politicians.id, isNpc: politicians.isNpc })
    .from(accountOwnership)
    .innerJoin(politicians, eq(accountOwnership.politicianId, politicians.id))
    .where(and(eq(accountOwnership.accountId, account.id), isNull(accountOwnership.releasedAt)))
    .limit(1);
  const pol = owned[0];
  if (!pol || pol.isNpc) return NextResponse.json({ error: "No owned politician" }, { status: 403 });

  const partyRows = await db.select().from(parties).where(eq(parties.id, parsed.data.partyId)).limit(1);
  const party = partyRows[0];
  if (!party || party.dissolvedAt) {
    return NextResponse.json({ error: "Party not found" }, { status: 404 });
  }
  if (!isJoinableParty(party.canonId)) {
    return NextResponse.json(
      { error: "Independents aggregate is not a membership party  -  leave your party to stand unaffiliated" },
      { status: 400 },
    );
  }

  if (parsed.data.factionId) {
    const fac = await db
      .select()
      .from(partyFactions)
      .where(
        and(eq(partyFactions.id, parsed.data.factionId), eq(partyFactions.partyId, party.id)),
      )
      .limit(1);
    if (!fac[0]) return NextResponse.json({ error: "Invalid faction for party" }, { status: 400 });
  }

  // Close any active membership
  await db
    .update(partyMemberships)
    .set({ leftAt: new Date() })
    .where(and(eq(partyMemberships.politicianId, pol.politicianId), isNull(partyMemberships.leftAt)));

  const inserted = await db
    .insert(partyMemberships)
    .values({
      politicianId: pol.politicianId,
      partyId: party.id,
      factionId: parsed.data.factionId ?? null,
      role: "member",
    })
    .returning({ id: partyMemberships.id });

  await db.insert(auditLog).values({
    eventType: "party_joined",
    actorAccountId: account.id,
    targetEntity: "party",
    targetId: party.id,
    payload: { politicianId: pol.politicianId, membershipId: inserted[0]?.id },
  });

  return NextResponse.json(
    {
      ok: true,
      membershipId: inserted[0]?.id,
      party: { id: party.id, shortName: party.shortName, name: party.name },
    },
    { status: 201 },
  );
}
