import { NextResponse } from "next/server";
import { eq } from "@lorsain/db/drizzle";
import { parties } from "@lorsain/db/schema";
import {
  getOpenLeadershipContestDetail,
  listNominationContestsForParty,
  describePartyNomination,
} from "@lorsain/db/services/nomination-rules-authoritative";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";

type Props = { params: Promise<{ partyId: string }> };

/** Authenticated contest desk: leadership + nomination contests for a party. */
export async function GET(_request: Request, { params }: Props) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!account.emailVerified) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { partyId } = await params;
  const db = getDb();
  const [party] = await db.select().from(parties).where(eq(parties.id, partyId)).limit(1);
  if (!party) return NextResponse.json({ error: "Party not found" }, { status: 404 });

  const leadership = await getOpenLeadershipContestDetail(db, partyId);
  const nominations = await listNominationContestsForParty(db, partyId);
  const procedure = describePartyNomination(party.canonId);

  return NextResponse.json({
    partyId,
    canonId: party.canonId,
    procedure,
    leadership,
    nominations,
  });
}
