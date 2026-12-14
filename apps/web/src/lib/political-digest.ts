/**
 * Returning-player political digest from public simulation records.
 * Does not expose private NPC goals or internal decision logs.
 */
import { desc, eq, inArray } from "@lorsain/db/drizzle";
import { auditLog, bills, parties, politicians } from "@lorsain/db/schema";
import type { Database } from "@lorsain/db";

export type DigestItem = {
  id: string;
  kind: string;
  title: string;
  detail: string;
  href?: string;
  relevance: "national" | "party" | "constituency" | "personal" | "legislative";
};

const PUBLIC_EVENTS = new Set([
  "election.resolved",
  "legislature.bill_introduced",
  "legislature.bill_enacted",
  "executive.minister_appointed",
  "party.leadership_changed",
  "leadership_contest_resolved",
  "endorsement_created",
  "npc.endorsement",
  "government.agenda_refreshed",
  "opposition.agenda_refreshed",
  "candidacy.filed",
  "npc.career_filing",
  "faction_joined",
  "statement_published",
]);

function asObj(payload: unknown): Record<string, unknown> {
  return payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
}

export async function buildPoliticalDigest(
  db: Database,
  opts: {
    limit?: number;
    partyId?: string | null;
    partyName?: string | null;
    politicianId?: string | null;
    constituencyId?: string | null;
    actionsRemaining?: number | null;
  },
): Promise<DigestItem[]> {
  const limit = opts.limit ?? 8;
  const out: DigestItem[] = [];

  if (opts.actionsRemaining != null && opts.actionsRemaining > 0) {
    out.push({
      id: "ap-renew",
      kind: "Resources",
      title: "Monthly political action allowance available",
      detail: `${opts.actionsRemaining} action${opts.actionsRemaining === 1 ? "" : "s"} remain this fictional month.`,
      href: "/agenda#organize",
      relevance: "personal",
    });
  }

  const recentBills = await db
    .select({
      id: bills.id,
      title: bills.title,
      shortCode: bills.shortCode,
      status: bills.status,
    })
    .from(bills)
    .orderBy(desc(bills.introducedAt))
    .limit(6)
    .catch(() => []);

  const introduced = recentBills.filter((b) => /introduced|committee|floor/i.test(String(b.status)));
  if (introduced.length >= 1) {
    out.push({
      id: "bills-intro",
      kind: "Legislation",
      title:
        introduced.length === 1
          ? `${introduced[0]!.shortCode}: ${introduced[0]!.title}`
          : `${introduced.length} legislative proposals are active`,
      detail:
        introduced.length === 1
          ? "Recently introduced proposal on the Assembly calendar."
          : "New or advancing bills may affect party priorities and floor votes.",
      href: introduced.length === 1 ? `/assembly/bills/${introduced[0]!.id}` : "/assembly/bills",
      relevance: "legislative",
    });
  }

  const rows = await db
    .select({
      id: auditLog.id,
      eventType: auditLog.eventType,
      payload: auditLog.payload,
      targetId: auditLog.targetId,
    })
    .from(auditLog)
    .orderBy(desc(auditLog.createdAt))
    .limit(40)
    .catch(() => []);

  const polIds = new Set<string>();
  for (const row of rows) {
    const p = asObj(row.payload);
    for (const k of ["politicianId", "fromPoliticianId", "toPoliticianId", "ministerId", "winnerId"]) {
      if (typeof p[k] === "string") polIds.add(String(p[k]));
    }
  }
  const polMap = new Map<string, { fullName: string; slug: string }>();
  if (polIds.size) {
    const pols = await db
      .select({ id: politicians.id, fullName: politicians.fullName, slug: politicians.slug })
      .from(politicians)
      .where(inArray(politicians.id, [...polIds]))
      .catch(() => []);
    for (const p of pols) polMap.set(p.id, { fullName: p.fullName, slug: p.slug });
  }

  let endorsementCount = 0;
  for (const row of rows) {
    if (!PUBLIC_EVENTS.has(row.eventType)) continue;
    const p = asObj(row.payload);

    if (row.eventType === "endorsement_created" || row.eventType === "npc.endorsement") {
      endorsementCount += 1;
      continue;
    }

    if (row.eventType === "party.leadership_changed" || row.eventType === "leadership_contest_resolved") {
      const party =
        (typeof p.partyName === "string" && p.partyName) ||
        (typeof p.party === "string" && p.party) ||
        opts.partyName;
      const winner =
        (typeof p.leaderName === "string" && p.leaderName) ||
        (typeof p.winnerId === "string" && polMap.get(String(p.winnerId))?.fullName);
      const touchesParty =
        !opts.partyId ||
        (typeof p.partyId === "string" && p.partyId === opts.partyId) ||
        (party && opts.partyName && String(party).includes(opts.partyName));
      out.push({
        id: `lead-${row.id}`,
        kind: "Party",
        title: winner && party ? `${winner} leads ${party}` : "Party leadership changed",
        detail: touchesParty
          ? "Leadership change in your political family may reset organizational priorities."
          : "A party leadership change reshapes national politics.",
        href: "/parties",
        relevance: touchesParty ? "party" : "national",
      });
      continue;
    }

    if (row.eventType === "executive.minister_appointed") {
      const who =
        (typeof p.ministerName === "string" && p.ministerName) ||
        (typeof p.ministerId === "string" && polMap.get(String(p.ministerId))?.fullName);
      const portfolio =
        (typeof p.portfolio === "string" && p.portfolio) ||
        (typeof p.portfolioName === "string" && p.portfolioName);
      if (who && portfolio) {
        out.push({
          id: `cab-${row.id}`,
          kind: "Government",
          title: `${who} appointed to ${portfolio}`,
          detail: "Cabinet composition affects how national policy is executed.",
          href: "/executive/cabinet",
          relevance: "national",
        });
      }
      continue;
    }

    if (row.eventType === "government.agenda_refreshed" || row.eventType === "opposition.agenda_refreshed") {
      const side = row.eventType.startsWith("opposition") ? "Opposition" : "Government";
      out.push({
        id: `agenda-${row.id}`,
        kind: side,
        title: `${side} refreshed legislative priorities`,
        detail:
          opts.partyName
            ? `Organizational priorities may affect ${opts.partyName} members' opportunities.`
            : "Priority shifts can change the Assembly calendar.",
        href: "/assembly",
        relevance: opts.partyId ? "party" : "national",
      });
      continue;
    }

    if (row.eventType === "election.resolved") {
      out.push({
        id: `el-${row.id}`,
        kind: "Election",
        title: "Election results recorded",
        detail: "Representation and leverage have shifted in at least one race.",
        href: "/elections",
        relevance: "national",
      });
    }

    if (out.length >= limit) break;
  }

  if (endorsementCount >= 2) {
    out.push({
      id: "endorsement-digest",
      kind: "Relationships",
      title: `${endorsementCount} public endorsements recorded recently`,
      detail: "Grouped organizational support activity — open politician dossiers for detail.",
      href: "/politicians",
      relevance: "national",
    });
  } else if (endorsementCount === 1) {
    out.push({
      id: "endorsement-one",
      kind: "Relationships",
      title: "A public endorsement was recorded",
      detail: "Political relationships continue to form in public view.",
      href: "/politicians",
      relevance: "national",
    });
  }

  // De-dupe by title, keep order
  const seen = new Set<string>();
  const unique: DigestItem[] = [];
  for (const item of out) {
    const key = `${item.kind}:${item.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
    if (unique.length >= limit) break;
  }
  return unique;
}

/** Lightweight party name lookup helper for digest callers. */
export async function resolvePartyLabel(db: Database, partyId: string | null | undefined) {
  if (!partyId) return null;
  const [row] = await db
    .select({ name: parties.name, short: parties.shortName })
    .from(parties)
    .where(eq(parties.id, partyId))
    .limit(1);
  return row ?? null;
}
