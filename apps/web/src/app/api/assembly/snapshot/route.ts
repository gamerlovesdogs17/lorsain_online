import { NextResponse } from "next/server";
import { eq, sql } from "@lorsain/db/drizzle";
import { legislativeVotes, politicians } from "@lorsain/db/schema";
import { formatGameDate } from "@lorsain/sim-core";
import {
  isNonReleaseBillTitle,
  isPlaceholderNpcBill,
} from "@lorsain/db/services/npc-bill-cleanup";
import { getLiveAssemblySnapshot } from "@/lib/assembly";
import { listBills } from "@/lib/legislature";
import { getDb } from "@/lib/db";

export async function GET() {
  const live = await getLiveAssemblySnapshot();
  const recentBills = await listBills(16);
  const db = getDb();
  const openVotes = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(legislativeVotes)
    .where(eq(legislativeVotes.status, "open"));

  const bills = [];
  for (const b of recentBills) {
    let isNpcSponsor = false;
    if (b.introducedBy) {
      const [pol] = await db
        .select({ isNpc: politicians.isNpc })
        .from(politicians)
        .where(eq(politicians.id, b.introducedBy))
        .limit(1);
      isNpcSponsor = Boolean(pol?.isNpc);
    }
    if (
      isPlaceholderNpcBill({
        id: b.id,
        title: b.title,
        status: b.status,
        isNpcSponsor,
        metadata: (b as { metadata?: Record<string, unknown> }).metadata,
      }) ||
      isNonReleaseBillTitle(b.title, b.shortCode)
    ) {
      continue;
    }
    bills.push({
      id: b.id,
      shortCode: b.shortCode,
      title: b.title,
      statusLabel: b.status,
    });
    if (bills.length >= 5) break;
  }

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
