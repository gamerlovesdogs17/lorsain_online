import { NextResponse } from "next/server";
import { and, eq, isNull } from "@lorsain/db/drizzle";
import { z } from "zod";
import {
  auditLog,
  candidacies,
  parties,
  partyMemberships,
  partyNominations,
} from "@lorsain/db/schema";
import { getPartyById } from "@lorsain/content/parties";
import { getNominationRule } from "@lorsain/content/party-rules";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { requirePartyPermission } from "@/lib/party-authz";
import { getDb } from "@/lib/db";

const Body = z.object({
  electionId: z.string().uuid(),
  politicianId: z.string().uuid(),
  partyId: z.string().uuid(),
});

/**
 * Party nomination authority depends on canonical nomination_rule_id.
 * Leader-authority parties: leader/deputy with nominate_candidates.
 * Membership-ballot / convention: record as "pending" unless caller is leader (provisional MVP approval).
 * Independent: self only.
 */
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
  const partyRows = await db.select().from(parties).where(eq(parties.id, parsed.data.partyId)).limit(1);
  const party = partyRows[0];
  if (!party) return NextResponse.json({ error: "Party not found" }, { status: 404 });

  const canon = getPartyById(party.canonId);
  if (!canon) return NextResponse.json({ error: "Unknown party" }, { status: 400 });
  const rule = getNominationRule(canon);

  if (rule.nominationAuthority === "self") {
    if (parsed.data.politicianId !== me.id) {
      return NextResponse.json({ error: "Independents self-nominate only" }, { status: 403 });
    }
  } else {
    const perm = await requirePartyPermission(me.id, parsed.data.partyId, "nominate_candidates");
    if (!perm.ok) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const mem = await db
    .select()
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.politicianId, parsed.data.politicianId),
        eq(partyMemberships.partyId, parsed.data.partyId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);
  if (!mem[0] && rule.nominationAuthority !== "self") {
    return NextResponse.json({ error: "Nominee must be a party member" }, { status: 400 });
  }

  const cand = await db
    .select()
    .from(candidacies)
    .where(
      and(
        eq(candidacies.electionId, parsed.data.electionId),
        eq(candidacies.politicianId, parsed.data.politicianId),
        isNull(candidacies.withdrewAt),
      ),
    )
    .limit(1);
  if (!cand[0]) return NextResponse.json({ error: "File candidacy first" }, { status: 400 });

  // Membership / convention parties: open a real nomination contest and file contestant
  if (rule.nominationAuthority === "membership_ballot" || rule.nominationAuthority === "convention") {
    const {
      ensureNominationContest,
      fileNominationContestant,
    } = await import("@lorsain/db/services/nomination-rules-authoritative");
    const contest = await ensureNominationContest(db, {
      electionId: parsed.data.electionId,
      partyId: parsed.data.partyId,
    });
    if (!contest.ok) {
      return NextResponse.json({ error: contest.error }, { status: 400 });
    }
    const filed = await fileNominationContestant(db, {
      contestId: contest.contest.id,
      politicianId: parsed.data.politicianId,
    });
    if (!filed.ok) {
      return NextResponse.json({ error: filed.error }, { status: 400 });
    }
    await db.insert(auditLog).values({
      eventType: "party_nomination_contest_filed",
      actorAccountId: account.id,
      targetEntity: "election",
      targetId: parsed.data.electionId,
      payload: { contestId: contest.contest.id, rule: rule.ruleId },
    });
    return NextResponse.json(
      { ok: true, contestId: contest.contest.id, status: "pending_ballot" },
      { status: 201 },
    );
  }

  const status = "approved";

  const existing = await db
    .select()
    .from(partyNominations)
    .where(
      and(
        eq(partyNominations.electionId, parsed.data.electionId),
        eq(partyNominations.politicianId, parsed.data.politicianId),
      ),
    )
    .limit(1);
  if (existing[0]) return NextResponse.json({ error: "Already nominated" }, { status: 409 });

  const row = await db
    .insert(partyNominations)
    .values({
      electionId: parsed.data.electionId,
      partyId: parsed.data.partyId,
      politicianId: parsed.data.politicianId,
      nominatedByPoliticianId: me.id,
      status,
    })
    .returning({ id: partyNominations.id });

  await db.insert(auditLog).values({
    eventType: "party_nomination",
    actorAccountId: account.id,
    targetEntity: "election",
    targetId: parsed.data.electionId,
    payload: { nominationId: row[0]?.id, status, rule: rule.ruleId },
  });

  return NextResponse.json({ ok: true, id: row[0]?.id, status }, { status: 201 });
}
