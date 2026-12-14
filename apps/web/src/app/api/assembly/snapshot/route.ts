import { NextResponse } from "next/server";
import { eq, sql } from "@lorsain/db/drizzle";
import { legislativeVotes, politicians, worldState } from "@lorsain/db/schema";
import { formatGameDate } from "@lorsain/sim-core";
import {
  isNonReleaseBillTitle,
  isPlaceholderNpcBill,
} from "@lorsain/db/services/npc-bill-cleanup";
import { getLiveAssemblySnapshot } from "@/lib/assembly";
import { listBills } from "@/lib/legislature";
import { getDb } from "@/lib/db";
import { resolvePortraitUrls } from "@/lib/portraits-batch";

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

  const leaderIds = [live.speaker?.id, live.president?.id].filter(Boolean) as string[];
  const portraits = leaderIds.length ? await resolvePortraitUrls(leaderIds) : new Map();

  const withPortrait = (
    h: typeof live.speaker,
  ):
    | (NonNullable<typeof live.speaker> & { portraitUrl: string | null })
    | null => {
    if (!h) return null;
    return { ...h, portraitUrl: portraits.get(h.id)?.url ?? null };
  };

  const [ws] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const meta = ws?.metadata && typeof ws.metadata === "object" ? (ws.metadata as Record<string, unknown>) : {};
  const govAgenda =
    meta.governingAgenda && typeof meta.governingAgenda === "object"
      ? (meta.governingAgenda as { items?: Array<{ domain: string; direction: string; priority: number }> })
      : null;
  const oppAgenda =
    meta.oppositionAgenda && typeof meta.oppositionAgenda === "object"
      ? (meta.oppositionAgenda as { items?: Array<{ domain: string; direction: string; priority: number }> })
      : null;

  return NextResponse.json({
    gameDateLabel: formatGameDate(live.gameDate),
    occupiedSeats: live.occupiedSeats,
    totalSeats: live.totalSeats,
    vacantSeats: live.vacantSeats,
    majorityThreshold: live.majorityThreshold,
    parties: live.parties,
    speaker: withPortrait(live.speaker),
    president: withPortrait(live.president),
    openVotes: Number(openVotes[0]?.n ?? 0),
    bills,
    governmentLabel:
      (typeof meta.governingPartyShort === "string" && meta.governingPartyShort) || "Government",
    oppositionLabel:
      (typeof meta.oppositionPartyShort === "string" && meta.oppositionPartyShort) ||
      (typeof meta.oppositionPartyName === "string" && meta.oppositionPartyName) ||
      "Opposition",
    governmentItems: Array.isArray(govAgenda?.items) ? govAgenda!.items! : [],
    oppositionItems: Array.isArray(oppAgenda?.items) ? oppAgenda!.items! : [],
  });
}
