import { and, asc, eq, isNull, sql } from "@lorsain/db/drizzle";
import {
  assemblySeats,
  offices,
  officeHolders,
  parties,
  partyMemberships,
  politicians,
  worldState,
} from "@lorsain/db/schema";
import { ASSEMBLY_SEAT_TOTAL, MAJORITY_THRESHOLD } from "@lorsain/content/parties";
import { getDb } from "@/lib/db";

export type LivePartySeats = {
  id: string;
  canonId: string;
  short: string;
  name: string;
  color: string;
  seats: number;
};

export type LiveAssemblySnapshot = {
  gameDate: string;
  totalSeats: number;
  occupiedSeats: number;
  vacantSeats: number;
  majorityThreshold: number;
  parties: LivePartySeats[];
  speaker: {
    id: string;
    fullName: string;
    slug: string;
    partyShort: string | null;
    partyColor: string | null;
  } | null;
  president: {
    id: string;
    fullName: string;
    slug: string;
    partyShort: string | null;
    partyColor: string | null;
  } | null;
};

export async function getLiveAssemblySnapshot(): Promise<LiveAssemblySnapshot> {
  const db = getDb();
  const ws = await db.select().from(worldState).limit(1);

  const seatRows = await db
    .select({
      partyId: assemblySeats.partyId,
      politicianId: assemblySeats.politicianId,
      vacatedAt: assemblySeats.vacatedAt,
    })
    .from(assemblySeats);

  const occupied = seatRows.filter((s) => s.politicianId && !s.vacatedAt);
  const vacantSeats = Math.max(0, ASSEMBLY_SEAT_TOTAL - occupied.length);

  const partyCounts = new Map<string, number>();
  for (const s of occupied) {
    if (!s.partyId) continue;
    partyCounts.set(s.partyId, (partyCounts.get(s.partyId) ?? 0) + 1);
  }

  const partyRows = await db.select().from(parties);
  const partiesLive: LivePartySeats[] = partyRows
    .map((p) => ({
      id: p.shortName,
      canonId: p.canonId,
      short: p.shortName,
      name: p.name,
      color: p.colorHex,
      seats: partyCounts.get(p.id) ?? 0,
    }))
    .filter((p) => p.seats > 0)
    .sort((a, b) => b.seats - a.seats);

  // If no live seats yet (unseeded), fall back empty rather than static canon
  async function holderFor(officeType: string) {
    const off = await db
      .select({ id: offices.id })
      .from(offices)
      .where(eq(offices.officeType, officeType))
      .limit(1);
    if (!off[0]) return null;
    const hold = await db
      .select({
        id: politicians.id,
        fullName: politicians.fullName,
        slug: politicians.slug,
      })
      .from(officeHolders)
      .innerJoin(politicians, eq(officeHolders.politicianId, politicians.id))
      .where(and(eq(officeHolders.officeId, off[0].id), isNull(officeHolders.vacatedAt)))
      .limit(1);
    const base = hold[0];
    if (!base) return null;
    const party = await db
      .select({
        partyShort: parties.shortName,
        partyColor: parties.colorHex,
      })
      .from(partyMemberships)
      .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
      .where(and(eq(partyMemberships.politicianId, base.id), isNull(partyMemberships.leftAt)))
      .limit(1);
    return {
      ...base,
      partyShort: party[0]?.partyShort ?? null,
      partyColor: party[0]?.partyColor ?? null,
    };
  }

  return {
    gameDate: ws[0]?.gameDate ?? "unknown",
    totalSeats: ASSEMBLY_SEAT_TOTAL,
    occupiedSeats: occupied.length,
    vacantSeats,
    majorityThreshold: MAJORITY_THRESHOLD,
    parties: partiesLive,
    speaker: await holderFor("assembly_speaker"),
    president: await holderFor("president"),
  };
}

export async function listConstituencySeats(constituencyId: string) {
  const db = getDb();
  return db
    .select({
      seatId: assemblySeats.id,
      seatIndex: assemblySeats.seatIndex,
      politicianId: assemblySeats.politicianId,
      fullName: politicians.fullName,
      slug: politicians.slug,
      partyShort: parties.shortName,
      partyColor: parties.colorHex,
      assumedAt: assemblySeats.assumedAt,
      vacatedAt: assemblySeats.vacatedAt,
    })
    .from(assemblySeats)
    .leftJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
    .leftJoin(parties, eq(assemblySeats.partyId, parties.id))
    .where(eq(assemblySeats.constituencyId, constituencyId))
    .orderBy(asc(assemblySeats.seatIndex));
}

export async function verifyAssemblySeatTotal(): Promise<{ ok: boolean; count: number }> {
  const db = getDb();
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(assemblySeats);
  return { ok: count === ASSEMBLY_SEAT_TOTAL, count };
}
