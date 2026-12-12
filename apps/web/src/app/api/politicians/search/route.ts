import { NextResponse } from "next/server";
import { and, eq, isNull, sql, asc } from "@lorsain/db/drizzle";
import {
  offices,
  officeHolders,
  parties,
  partyMemberships,
  politicians,
} from "@lorsain/db/schema";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";
import { getDb } from "@/lib/db";
import { getApprovedPortraitUrls } from "@/lib/portraits-batch";

function constituencyLabel(id: string | null | undefined): string | null {
  if (!id) return null;
  return constituencyDisplayName(id);
}

function matchesConstituencyFilter(id: string | null | undefined, needle: string): boolean {
  if (!needle) return true;
  if (!id) return false;
  const n = needle.toLowerCase();
  if (id.toLowerCase().includes(n)) return true;
  const label = constituencyLabel(id)?.toLowerCase() ?? "";
  return label.includes(n);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const party = (url.searchParams.get("party") ?? "").trim();
  const constituency = (url.searchParams.get("constituency") ?? "").trim();
  const office = (url.searchParams.get("office") ?? "").trim();
  const control = (url.searchParams.get("control") ?? "").trim();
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

  // Fetch a wider window when constituency/party post-filters apply.
  const fetchLimit = constituency || party || office ? Math.min(500, pageSize * 20) : pageSize;
  const fetchOffset = constituency || party || office ? 0 : offset;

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
      and(eq(partyMemberships.politicianId, politicians.id), isNull(partyMemberships.leftAt)),
    )
    .leftJoin(parties, eq(partyMemberships.partyId, parties.id))
    .where(and(...filters))
    .orderBy(asc(politicians.fullName))
    .limit(fetchLimit)
    .offset(fetchOffset);

  let filtered = rows;
  if (party) {
    const needle = party.toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.partyShort?.toLowerCase() === needle ||
        r.partyName?.toLowerCase().includes(needle),
    );
  }
  if (constituency) {
    filtered = filtered.filter((r) => matchesConstituencyFilter(r.homeConstituencyId, constituency));
  }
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

  const total = filtered.length;
  const pageRows =
    constituency || party || office
      ? filtered.slice(offset, offset + pageSize)
      : filtered;

  const portraitUrls = await getApprovedPortraitUrls(pageRows.map((r) => r.id));

  return NextResponse.json({
    page,
    pageSize,
    total,
    results: pageRows.map((r) => ({
      id: r.id,
      fullName: r.fullName,
      slug: r.slug,
      isNpc: r.isNpc,
      control: r.isNpc ? "computer" : "human",
      constituencyId: r.homeConstituencyId,
      constituencyLabel: constituencyLabel(r.homeConstituencyId),
      party: r.partyName
        ? { name: r.partyName, short: r.partyShort, color: r.partyColor }
        : null,
      portraitUrl: portraitUrls.get(r.id) ?? null,
      href: `/politicians/${r.slug}`,
    })),
  });
}
