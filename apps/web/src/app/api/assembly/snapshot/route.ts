import { NextResponse } from "next/server";
import { eq, sql } from "@lorsain/db/drizzle";
import { legislativeVotes } from "@lorsain/db/schema";
import { formatGameDate } from "@lorsain/sim-core";
import { getLiveAssemblySnapshot } from "@/lib/assembly";
import { listBills } from "@/lib/legislature";
import { getDb } from "@/lib/db";

export async function GET() {
  const live = await getLiveAssemblySnapshot();
  const recentBills = await listBills(8);
  const db = getDb();
  const openVotes = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(legislativeVotes)
    .where(eq(legislativeVotes.status, "open"));

  const bills = recentBills
    .filter((b) => !/NPC Legislative Priority/i.test(b.title))
    .slice(0, 5)
    .map((b) => ({
      id: b.id,
      shortCode: b.shortCode,
      title: b.title,
      statusLabel: b.status,
    }));

  return NextResponse.json({
    gameDateLabel: formatGameDate(live.gameDate),
    occupiedSeats: live.occupiedSeats,
    totalSeats: live.totalSeats,
    vacantSeats: live.vacantSeats,
    majorityThreshold: live.majorityThreshold,
    parties: live.parties,
    speaker: live.speaker,
    president: live.president,
    openVotes: Number(openVotes[0]?.n ?? 0),
    bills,
  });
}
