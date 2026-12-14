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
  const discovery = (url.searchParams.get("discovery") ?? "").trim().toLowerCase();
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

  // Fetch a wider window when constituency/party/discovery post-filters apply.
  const needsWide = Boolean(constituency || party || office || discovery);
  const fetchLimit = needsWide ? Math.min(500, pageSize * 20) : pageSize;
  const fetchOffset = needsWide ? 0 : offset;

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
  const holders = await db
    .select({
      politicianId: officeHolders.politicianId,
      officeName: offices.name,
      officeType: offices.officeType,
    })
    .from(officeHolders)
    .innerJoin(offices, eq(officeHolders.officeId, offices.id))
    .where(isNull(officeHolders.vacatedAt));

  const officeByPol = new Map<string, { name: string; type: string | null }>();
  for (const h of holders) {
    if (!officeByPol.has(h.politicianId)) {
      officeByPol.set(h.politicianId, { name: h.officeName, type: h.officeType });
    }
  }

  if (office) {
    const needle = office.toLowerCase();
    const set = new Set(
      holders
        .filter(
          (h) =>
            h.officeName.toLowerCase().includes(needle) ||
            (h.officeType ?? "").toLowerCase().includes(needle),
        )
        .map((h) => h.politicianId),
    );
    filtered = filtered.filter((r) => set.has(r.id));
  }

  if (discovery === "leadership") {
    const set = new Set(
      holders
        .filter((h) => {
          const n = h.officeName.toLowerCase();
          const t = (h.officeType ?? "").toLowerCase();
          return (
            n.includes("president") ||
            n.includes("speaker") ||
            t.includes("president") ||
            t.includes("party_leader") ||
            n.includes("party leader")
          );
        })
        .map((h) => h.politicianId),
    );
    filtered = filtered.filter((r) => set.has(r.id));
  } else if (discovery === "cabinet") {
    const set = new Set(
      holders
        .filter((h) => {
          const n = h.officeName.toLowerCase();
          const t = (h.officeType ?? "").toLowerCase();
          return n.includes("minister") || t.includes("minister") || t.includes("cabinet");
        })
        .map((h) => h.politicianId),
    );
    filtered = filtered.filter((r) => set.has(r.id));
  } else if (discovery === "assembly") {
    const set = new Set(
      holders
        .filter((h) => {
          const n = h.officeName.toLowerCase();
          const t = (h.officeType ?? "").toLowerCase();
          return n.includes("assembly") || t.includes("assembly") || t.includes("legislat");
        })
        .map((h) => h.politicianId),
    );
    filtered = filtered.filter((r) => set.has(r.id));
  } else if (discovery === "candidates") {
    const { candidacies, elections } = await import("@lorsain/db/schema");
    const open = await db
      .select({ politicianId: candidacies.politicianId })
      .from(candidacies)
      .innerJoin(elections, eq(candidacies.electionId, elections.id))
      .where(sql`${elections.status} in ('open', 'filing', 'campaign', 'scheduled')`);
    const set = new Set(open.map((c) => c.politicianId));
    filtered = filtered.filter((r) => set.has(r.id));
  }

  const total = filtered.length;
  const pageRows = needsWide ? filtered.slice(offset, offset + pageSize) : filtered;

  const portraitUrls = await getApprovedPortraitUrls(pageRows.map((r) => r.id), {
    variant: "80w",
  });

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
      officeLabel: officeByPol.get(r.id)?.name ?? null,
      party: r.partyName
        ? { name: r.partyName, short: r.partyShort, color: r.partyColor }
        : null,
      portraitUrl: portraitUrls.get(r.id) ?? null,
      href: `/politicians/${r.slug}`,
    })),
  });
}
