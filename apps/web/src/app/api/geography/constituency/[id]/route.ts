import { NextResponse } from "next/server";
import { getConstituency } from "@lorsain/content/geography";
import { constituencyDisplayName, provinceDisplayName } from "@lorsain/content/geographic-names";
import { listConstituencySeats } from "@/lib/assembly";
import { getDb } from "@/lib/db";
import { and, desc, eq, isNull } from "@lorsain/db/drizzle";
import { elections, electionWindows } from "@lorsain/db/schema";

type Props = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Props) {
  const { id } = await params;
  const c = getConstituency(id);
  if (!c) return NextResponse.json({ error: "Unknown constituency" }, { status: 404 });

  const seats = await listConstituencySeats(id);
  const occupied = seats.filter((s) => s.politicianId && !s.vacatedAt);

  let openRace: {
    id: string;
    title: string;
    status: string;
    filingClosesAt: string | null;
    votingClosesAt: string | null;
  } | null = null;
  try {
    const db = getDb();
    const rows = await db
      .select({
        id: elections.id,
        status: elections.status,
        title: electionWindows.title,
        filingClosesAt: electionWindows.filingClosesAt,
        votingClosesAt: electionWindows.votingClosesAt,
        resolvedAt: elections.resolvedAt,
      })
      .from(elections)
      .innerJoin(electionWindows, eq(elections.id, electionWindows.electionId))
      .where(and(eq(elections.constituencyId, id), isNull(elections.resolvedAt)))
      .orderBy(desc(elections.scheduledAt))
      .limit(1);
    if (rows[0]) {
      openRace = {
        id: rows[0].id,
        title: rows[0].title,
        status: rows[0].status,
        filingClosesAt: rows[0].filingClosesAt?.toISOString?.() ?? null,
        votingClosesAt: rows[0].votingClosesAt?.toISOString?.() ?? null,
      };
    }
  } catch {
    /* ignore */
  }

  const rawShares = c.province_population_shares ?? [];
  const provinceShares = (
    Array.isArray(rawShares)
      ? rawShares.map((row) => ({
          id: row.province_id,
          name: provinceDisplayName(row.province_id),
          share: Number(row.share) || 0,
        }))
      : Object.entries(rawShares as Record<string, number>).map(([pid, share]) => ({
          id: pid,
          name: provinceDisplayName(pid),
          share: Number(share) || 0,
        }))
  )
    .filter((row) => row.share > 0 && row.id)
    .sort((a, b) => b.share - a.share);

  return NextResponse.json({
    id: c.id,
    name: constituencyDisplayName(c.id),
    seats: c.seats,
    population: c.population,
    pluralityProvinceId: c.plurality_province_id,
    pluralityProvinceName: c.plurality_province_name,
    crossesProvinceBoundaries: c.crosses_province_boundaries,
    provinceShares,
    description: `${constituencyDisplayName(c.id)} returns ${c.seats} Assembly members by STV. Its plurality home is ${c.plurality_province_name}${
      c.crosses_province_boundaries ? "; the district also draws voters across provincial lines" : ""
    }.`,
    representatives: occupied.map((s) => ({
      seatId: s.seatId,
      seatIndex: s.seatIndex,
      politicianId: s.politicianId,
      fullName: s.fullName,
      slug: s.slug,
      partyShort: s.partyShort,
      partyColor: s.partyColor,
    })),
    vacantSeats: Math.max(0, c.seats - occupied.length),
    openRace,
  });
}
