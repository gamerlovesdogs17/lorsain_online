import { NextResponse } from "next/server";
import { and, asc, eq, sql } from "@lorsain/db/drizzle";
import { bills, elections, electionWindows, parties, politicians } from "@lorsain/db/schema";
import {
  constituencyDisplayName,
  listNamedConstituencies,
  listNamedProvinces,
} from "@lorsain/content/geographic-names";
import { getDb } from "@/lib/db";

type Hit = {
  type: string;
  id: string;
  label: string;
  href: string;
  meta?: string | null;
};

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length < 2) {
    return NextResponse.json({ results: [] as Hit[] });
  }
  const needle = q.toLowerCase();
  const db = getDb();
  const results: Hit[] = [];

  try {
    const pols = await db
      .select({
        id: politicians.id,
        fullName: politicians.fullName,
        slug: politicians.slug,
        homeConstituencyId: politicians.homeConstituencyId,
      })
      .from(politicians)
      .where(
        and(eq(politicians.activityStatus, "active"), sql`${politicians.fullName} ilike ${`%${q}%`}`),
      )
      .orderBy(asc(politicians.fullName))
      .limit(8);
    for (const p of pols) {
      results.push({
        type: "Politician",
        id: p.id,
        label: p.fullName,
        href: `/politicians/${p.slug}`,
        meta: p.homeConstituencyId ? constituencyDisplayName(p.homeConstituencyId) : null,
      });
    }
  } catch {
    /* ignore */
  }

  try {
    const partyRows = await db
      .select({
        id: parties.id,
        name: parties.name,
        short: parties.shortName,
        canonId: parties.canonId,
      })
      .from(parties)
      .where(
        sql`${parties.name} ilike ${`%${q}%`} or ${parties.shortName} ilike ${`%${q}%`}`,
      )
      .limit(6);
    for (const p of partyRows) {
      results.push({
        type: "Party",
        id: p.id,
        label: p.name,
        href: `/parties/${p.canonId}`,
        meta: p.short,
      });
    }
  } catch {
    /* ignore */
  }

  for (const c of listNamedConstituencies()) {
    if (c.name.toLowerCase().includes(needle) || c.id.toLowerCase().includes(needle)) {
      results.push({
        type: "Constituency",
        id: c.id,
        label: c.name,
        href: `/elections?constituency=${encodeURIComponent(c.id)}`,
        meta: c.pluralityProvinceName,
      });
      if (results.filter((r) => r.type === "Constituency").length >= 5) break;
    }
  }

  for (const p of listNamedProvinces()) {
    if (p.name.toLowerCase().includes(needle) || p.id.toLowerCase().includes(needle)) {
      results.push({
        type: "Province",
        id: p.id,
        label: p.name,
        href: `/elections?province=${encodeURIComponent(p.id)}`,
      });
      if (results.filter((r) => r.type === "Province").length >= 4) break;
    }
  }

  try {
    const billRows = await db
      .select({ id: bills.id, title: bills.title, shortCode: bills.shortCode, status: bills.status })
      .from(bills)
      .where(sql`${bills.title} ilike ${`%${q}%`} or ${bills.shortCode} ilike ${`%${q}%`}`)
      .orderBy(asc(bills.shortCode))
      .limit(6);
    for (const b of billRows) {
      results.push({
        type: "Bill",
        id: b.id,
        label: `${b.shortCode}: ${b.title}`,
        href: `/assembly/bills/${b.id}`,
        meta: b.status,
      });
    }
  } catch {
    /* ignore */
  }

  try {
    const elec = await db
      .select({
        id: elections.id,
        title: electionWindows.title,
        constituencyId: elections.constituencyId,
      })
      .from(elections)
      .innerJoin(electionWindows, eq(elections.id, electionWindows.electionId))
      .where(sql`${electionWindows.title} ilike ${`%${q}%`}`)
      .orderBy(asc(electionWindows.title))
      .limit(6);
    for (const e of elec) {
      const place = e.constituencyId ? constituencyDisplayName(e.constituencyId) : null;
      results.push({
        type: "Election",
        id: e.id,
        label: place ? `${place} race` : e.title.replace(/\s* - \s*C\d+\s*$/i, "").trim() || e.title,
        href: `/campaign/${e.id}`,
        meta: place,
      });
    }
  } catch {
    /* ignore */
  }

  // Soft law/constitution hits via static routes when query matches keywords
  if ("constitution".includes(needle) || needle.includes("constitution") || needle.includes("charter")) {
    results.push({ type: "Law", id: "constitution", label: "Constitution of Terena", href: "/constitution" });
  }
  if ("laws".includes(needle) || needle.includes("statute") || needle.includes("code")) {
    results.push({ type: "Law", id: "laws", label: "Statute book", href: "/laws" });
  }

  return NextResponse.json({ results: results.slice(0, 24) });
}
