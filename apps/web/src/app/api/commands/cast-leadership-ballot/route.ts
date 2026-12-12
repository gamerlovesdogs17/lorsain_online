import { NextResponse } from "next/server";
import { z } from "zod";
import { auditLog } from "@lorsain/db/schema";
import { castLeadershipBallot } from "@lorsain/db/services/nomination-rules-authoritative";
import { assertNotPausedForCompetitiveAction } from "@lorsain/db/services/pause-action-gate";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";

const Body = z.object({
  contestId: z.string().uuid(),
  ranking: z.array(z.string().uuid()).min(1).max(24),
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

  const db = getDb();
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "party_leadership_contest");
  if (!pauseGate.ok) {
    const awaiting = pauseGate.reason === "awaiting_launch";
    return NextResponse.json(
      {
        error: awaiting
          ? "Leadership ballots cannot be cast until the world is officially launched. You may still prepare a contest (open filing) beforehand."
          : "Leadership ballots cannot be cast while the world is paused. You may still prepare a contest (open filing) before launch.",
      },
      { status: 423 },
    );
  }
  const result = await castLeadershipBallot(db, {
    contestId: parsed.data.contestId,
    voterPoliticianId: me.id,
    ranking: parsed.data.ranking,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  await db.insert(auditLog).values({
    eventType: "leadership_ballot_cast",
    actorAccountId: account.id,
    targetEntity: "politician",
    targetId: me.id,
    payload: {
      contestId: parsed.data.contestId,
      ranking: parsed.data.ranking,
      weight: result.weight,
      electorate: result.electorate,
    },
  });

  return NextResponse.json({
    ok: true,
    weight: result.weight,
    electorate: result.electorate,
  });
}
