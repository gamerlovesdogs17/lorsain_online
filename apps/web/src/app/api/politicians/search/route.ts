import { NextResponse } from "next/server";
import { and, eq, isNull, sql, asc } from "@lorsain/db/drizzle";
import {
  offices,
  officeHolders,
  parties,
  partyMemberships,
  politicians,
} from "@lorsain/db/schema";
import { getDb } from "@/lib/db";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const party = (url.searchParams.get("party") ?? "").trim();
  const constituency = (url.searchParams.get("constituency") ?? "").trim();
  const office = (url.searchParams.get("office") ?? "").trim();
  const control = (url.searchParams.get("control") ?? "").trim(); // human | npc | all
  const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
  const pageSize = Math.min(50, Math.max(1, Number(url.searchParams.get("pageSize") ?? "20") || 20));
  const offset = (page - 1) * pageSize;

  const db = getDb();
  const filters = [eq(politicians.activityStatus, "active")];

  if (q) {
    filters.push(sql`${politicians.fullName} ilike ${`%${q}%`}`);
  }
  if (control === "human") filters.push(eq(politicians.isNpc, false));
  if (control === "npc") filters.push(eq(politicians.isNpc, true));
  if (constituency) filters.push(eq(politicians.homeConstituencyId, constituency));

  const rows = await db
    .select({
      id: politicians.id,
      fullName: politicians.fullName,
      slug: politicians.slug,
      isNpc: politicians.isNpc,
      homeConstituencyId: politicians.homeConstituencyId,
      partyName: parties.name,
      partyShort: parties.shortName,
      partyColor: parties.colorHex,
    })
    .from(politicians)
    .leftJoin(
      partyMemberships,
      and(
        eq(partyMemberships.politicianId, politicians.id),
        isNull(partyMemberships.leftAt),
      ),
    )
    .leftJoin(parties, eq(partyMemberships.partyId, parties.id))
    .where(and(...filters))
    .orderBy(asc(politicians.fullName))
    .limit(pageSize)
    .offset(offset);

  let filtered = rows;
  if (party) {
    const needle = party.toLowerCase();
    filtered = rows.filter(
      (r) =>
        r.partyShort?.toLowerCase() === needle ||
        r.partyName?.toLowerCase().includes(needle),
    );
  }

  // Optional office filter (post-filter for simplicity on small pages)
  if (office) {
    const holders = await db
      .select({ politicianId: officeHolders.politicianId, officeName: offices.name })
      .from(officeHolders)
      .innerJoin(offices, eq(officeHolders.officeId, offices.id))
      .where(isNull(officeHolders.vacatedAt));
    const set = new Set(
      holders
        .filter((h) => h.officeName.toLowerCase().includes(office.toLowerCase()))
        .map((h) => h.politicianId),
    );
    filtered = filtered.filter((r) => set.has(r.id));
  }

  const countRows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(politicians)
    .where(and(...filters));

  return NextResponse.json({
    page,
    pageSize,
    total: Number(countRows[0]?.n ?? filtered.length),
    results: filtered.map((r) => ({
      id: r.id,
      fullName: r.fullName,
      slug: r.slug,
      isNpc: r.isNpc,
      control: r.isNpc ? "computer" : "human",
      constituencyId: r.homeConstituencyId,
      party: r.partyName
        ? { name: r.partyName, short: r.partyShort, color: r.partyColor }
        : null,
      href: `/politicians/${r.slug}`,
    })),
  });
}
