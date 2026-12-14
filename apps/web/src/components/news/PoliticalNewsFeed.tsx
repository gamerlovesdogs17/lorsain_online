import Link from "next/link";
import { desc, eq, inArray } from "@lorsain/db/drizzle";
import {
  auditLog,
  bills,
  elections,
  electionWindows,
  parties,
  politicians,
} from "@lorsain/db/schema";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";
import { getDb } from "@/lib/db";
import {
  newsDedupeKey,
  rankNewsCandidates,
  shouldPublishNewsEvent,
} from "@lorsain/sim-core";

type Headline = { text: string; href?: string };

const INTERESTING = new Set([
  "election.resolved",
  "endorsement_created",
  "npc.endorsement",
  "npc.commitment_request",
  "faction_joined",
  "statement_published",
  "leadership_contest_resolved",
  "politician.relocated",
  "legislature.bill_introduced",
  "legislature.bill_enacted",
  "executive.minister_appointed",
  "executive.ministerial_directive",
  "party.leadership_changed",
  "constitution.amendment_enacted",
  "candidacy.filed",
  "npc.career_filing",
  "political.organizing",
  "government.agenda_refreshed",
  "opposition.agenda_refreshed",
]);

function asObj(payload: unknown): Record<string, unknown> {
  return payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
}

function formatWhen(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  // Real-world event timestamp (not Terena game calendar)
  try {
    // Prefer player-facing presentation; news feed is server-rendered without account TZ,
    // so default Central Time (America/Chicago) matching Phase 6.2 prefs.
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(d);
  } catch {
    return "—";
  }
}

export async function PoliticalNewsFeed({ limit = 10 }: { limit?: number }) {
  const db = getDb();
  const rows = await db
    .select({
      id: auditLog.id,
      eventType: auditLog.eventType,
      payload: auditLog.payload,
      createdAt: auditLog.createdAt,
      targetId: auditLog.targetId,
    })
    .from(auditLog)
    .orderBy(desc(auditLog.createdAt))
    .limit(Math.max(limit * 6, 48));

  const polIds = new Set<string>();
  const partyIds = new Set<string>();
  const billIds = new Set<string>();
  const electionIds = new Set<string>();

  for (const row of rows) {
    if (!INTERESTING.has(row.eventType)) continue;
    const p = asObj(row.payload);
    for (const key of [
      "politicianId",
      "fromPoliticianId",
      "toPoliticianId",
      "from",
      "winnerId",
      "authorId",
      "ministerId",
    ]) {
      if (typeof p[key] === "string") polIds.add(String(p[key]));
    }
    if (Array.isArray(p.elected)) {
      for (const id of p.elected) if (typeof id === "string") polIds.add(id);
    }
    if (typeof p.partyId === "string") partyIds.add(String(p.partyId));
    if (typeof p.billId === "string") billIds.add(String(p.billId));
    if (typeof p.electionId === "string") electionIds.add(String(p.electionId));
    if (row.eventType === "election.resolved" && row.targetId) electionIds.add(row.targetId);
    if (row.eventType === "npc.endorsement" && row.targetId) polIds.add(row.targetId);
    if (row.eventType === "npc.career_filing" && row.targetId) electionIds.add(row.targetId);
    if (typeof p.endorsementId === "string") {
      /* resolved below via join if needed */
    }
  }

  const polMap = new Map<string, { fullName: string; slug: string }>();
  if (polIds.size) {
    const pols = await db
      .select({ id: politicians.id, fullName: politicians.fullName, slug: politicians.slug })
      .from(politicians)
      .where(inArray(politicians.id, [...polIds]));
    for (const p of pols) polMap.set(p.id, { fullName: p.fullName, slug: p.slug });
  }

  const partyMap = new Map<string, { name: string; short: string; canonId: string }>();
  if (partyIds.size) {
    const ps = await db
      .select({
        id: parties.id,
        name: parties.name,
        short: parties.shortName,
        canonId: parties.canonId,
      })
      .from(parties)
      .where(inArray(parties.id, [...partyIds]));
    for (const p of ps) partyMap.set(p.id, { name: p.name, short: p.short, canonId: p.canonId });
  }

  const billMap = new Map<string, { title: string; shortCode: string }>();
  if (billIds.size) {
    const bs = await db
      .select({ id: bills.id, title: bills.title, shortCode: bills.shortCode })
      .from(bills)
      .where(inArray(bills.id, [...billIds]));
    for (const b of bs) billMap.set(b.id, { title: b.title, shortCode: b.shortCode });
  }

  const electionMap = new Map<
    string,
    { title: string; constituencyId: string | null; elected?: string[] }
  >();
  if (electionIds.size) {
    const es = await db
      .select({
        id: elections.id,
        constituencyId: elections.constituencyId,
        title: electionWindows.title,
        resultSummary: elections.resultSummary,
      })
      .from(elections)
      .innerJoin(electionWindows, eq(elections.id, electionWindows.electionId))
      .where(inArray(elections.id, [...electionIds]));
    for (const e of es) {
      const summary =
        e.resultSummary && typeof e.resultSummary === "object"
          ? (e.resultSummary as Record<string, unknown>)
          : {};
      const elected = Array.isArray(summary.elected)
        ? (summary.elected as string[])
        : undefined;
      electionMap.set(e.id, {
        title: e.title,
        constituencyId: e.constituencyId,
        elected,
      });
      if (elected) for (const id of elected) polIds.add(id);
    }
    // Second pass for newly discovered elected IDs
    const missing = [...polIds].filter((id) => !polMap.has(id));
    if (missing.length) {
      const more = await db
        .select({ id: politicians.id, fullName: politicians.fullName, slug: politicians.slug })
        .from(politicians)
        .where(inArray(politicians.id, missing));
      for (const p of more) polMap.set(p.id, { fullName: p.fullName, slug: p.slug });
    }
  }

  // Enrich endorsements that only store endorsementId  -  skip if we cannot name parties
  const items: { id: string; text: string; when: string; href?: string }[] = [];
  const ranked = rankNewsCandidates(
    rows.filter((r) => INTERESTING.has(r.eventType) && shouldPublishNewsEvent(r.eventType)),
  );
  const seen = new Set<string>();

  for (const row of ranked) {
    if (!INTERESTING.has(row.eventType) || !shouldPublishNewsEvent(row.eventType)) continue;
    const dayBucket = row.createdAt
      ? new Date(row.createdAt).toISOString().slice(0, 10)
      : "day";
    const dedupe = newsDedupeKey(row.eventType, row.targetId, dayBucket);
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const p = asObj(row.payload);
    let headline: Headline | null = null;

    switch (row.eventType) {
      case "election.resolved": {
        const eid = row.targetId ?? (typeof p.electionId === "string" ? p.electionId : null);
        const el = eid ? electionMap.get(eid) : null;
        const place = el?.constituencyId
          ? constituencyDisplayName(el.constituencyId)
          : el?.title?.replace(/\s* - \s*C\d+\s*$/i, "").trim();
        const electedIds = (Array.isArray(p.elected) ? p.elected : el?.elected) as
          | string[]
          | undefined;
        const names = (electedIds ?? [])
          .map((id) => polMap.get(String(id))?.fullName)
          .filter(Boolean)
          .slice(0, 3);
        if (!place && names.length === 0) break;
        const text =
          names.length && place
            ? `${place} results: ${names.join(", ")}${
                (electedIds?.length ?? 0) > 3 ? " and others" : ""
              } elected.`
            : place
              ? `Election results recorded for ${place}.`
              : "";
        if (!text) break;
        headline = {
          text,
          href: eid ? `/campaign/${eid}` : "/elections",
        };
        break;
      }
      case "statement_published": {
        const author =
          (typeof p.author === "string" && p.author) ||
          (typeof p.authorName === "string" && p.authorName) ||
          (typeof p.authorId === "string" && polMap.get(String(p.authorId))?.fullName);
        const slug =
          (typeof p.authorSlug === "string" && p.authorSlug) ||
          (typeof p.authorId === "string" && polMap.get(String(p.authorId))?.slug);
        if (!author) break;
        headline = {
          text: `${author} published a political statement.`,
          href: slug ? `/politicians/${slug}` : "/politicians",
        };
        break;
      }
      case "endorsement_created":
      case "npc.endorsement": {
        const fromId =
          (typeof p.fromPoliticianId === "string" && p.fromPoliticianId) ||
          (typeof p.from === "string" && p.from) ||
          null;
        const toId =
          (typeof p.toPoliticianId === "string" && p.toPoliticianId) ||
          (typeof row.targetId === "string" && row.targetId) ||
          null;
        const from =
          (typeof p.fromName === "string" && p.fromName) ||
          (fromId ? polMap.get(fromId)?.fullName : null);
        const to =
          (typeof p.toName === "string" && p.toName) ||
          (toId ? polMap.get(toId)?.fullName : null);
        const toSlug =
          (typeof p.toSlug === "string" && p.toSlug) ||
          (toId ? polMap.get(toId)?.slug : null);
        if (!from || !to) break;
        headline = {
          text: `${from} endorsed ${to}.`,
          href: toSlug ? `/politicians/${toSlug}` : "/politicians",
        };
        break;
      }
      case "faction_joined": {
        const who =
          (typeof p.politicianName === "string" && p.politicianName) ||
          (typeof p.politicianId === "string" && polMap.get(String(p.politicianId))?.fullName);
        const faction = typeof p.factionName === "string" ? p.factionName : typeof p.faction === "string" ? p.faction : null;
        if (!who) break;
        headline = {
          text: faction ? `${who} joined the ${faction} faction.` : `${who} joined a party faction.`,
          href: "/parties",
        };
        break;
      }
      case "leadership_contest_resolved":
      case "party.leadership_changed": {
        const winner =
          (typeof p.leaderName === "string" && p.leaderName) ||
          (typeof p.winnerId === "string" && polMap.get(String(p.winnerId))?.fullName);
        const party =
          (typeof p.partyName === "string" && p.partyName) ||
          (typeof p.party === "string" && p.party) ||
          (typeof p.partyId === "string" && partyMap.get(String(p.partyId))?.name);
        if (!winner && !party) break;
        headline = {
          text:
            winner && party
              ? `${winner} took leadership of ${party}.`
              : winner
                ? `${winner} won a party leadership contest.`
                : `Leadership changed in ${party}.`,
          href: "/parties",
        };
        break;
      }
      case "politician.relocated": {
        const who =
          typeof p.politicianId === "string"
            ? polMap.get(String(p.politicianId))?.fullName
            : null;
        const to =
          typeof p.toConstituencyId === "string"
            ? constituencyDisplayName(String(p.toConstituencyId))
            : null;
        if (!who || !to) break;
        headline = {
          text: `${who} relocated their political home to ${to}.`,
          href: "/politicians",
        };
        break;
      }
      case "legislature.bill_introduced":
      case "legislature.bill_enacted": {
        const billId = typeof p.billId === "string" ? p.billId : null;
        const bill = billId ? billMap.get(billId) : null;
        const title =
          bill?.title || (typeof p.title === "string" ? p.title : null);
        const code = bill?.shortCode;
        if (!title) break;
        const enacted = row.eventType === "legislature.bill_enacted";
        headline = {
          text: enacted
            ? `${code ? `${code}: ` : ""}${title} became law.`
            : `${code ? `${code}: ` : ""}${title} was introduced.`,
          href: billId ? `/assembly/bills/${billId}` : "/assembly/bills",
        };
        break;
      }
      case "executive.minister_appointed": {
        const who =
          (typeof p.ministerName === "string" && p.ministerName) ||
          (typeof p.politicianName === "string" && p.politicianName) ||
          (typeof p.ministerId === "string" && polMap.get(String(p.ministerId))?.fullName);
        const portfolio =
          (typeof p.portfolio === "string" && p.portfolio) ||
          (typeof p.portfolioName === "string" && p.portfolioName);
        if (!who || !portfolio) break;
        headline = {
          text: `${who} was appointed to ${portfolio}.`,
          href: "/executive/cabinet",
        };
        break;
      }
      case "constitution.amendment_enacted": {
        const title = typeof p.title === "string" ? p.title : null;
        if (!title) break;
        headline = {
          text: `Constitutional amendment enacted: ${title}.`,
          href: "/constitution/amendments",
        };
        break;
      }
      case "candidacy.filed":
      case "npc.career_filing": {
        const who =
          (typeof p.candidateName === "string" && p.candidateName) ||
          (typeof p.politicianName === "string" && p.politicianName) ||
          (typeof p.politicianId === "string" && polMap.get(String(p.politicianId))?.fullName);
        const electionId =
          (typeof p.electionId === "string" && p.electionId) ||
          (typeof row.targetId === "string" && row.targetId) ||
          null;
        const el = electionId ? electionMap.get(electionId) : null;
        const race =
          (typeof p.electionTitle === "string" && p.electionTitle) ||
          (typeof p.constituencyId === "string" &&
            constituencyDisplayName(String(p.constituencyId))) ||
          (el?.constituencyId ? constituencyDisplayName(el.constituencyId) : null) ||
          el?.title ||
          null;
        if (!who) break;
        headline = {
          text: race ? `${who} filed to run in ${race}.` : `${who} filed a candidacy.`,
          href: electionId ? `/campaign/${electionId}` : "/elections",
        };
        break;
      }
      case "opposition.agenda_refreshed": {
        const domains = Array.isArray(p.domains) ? (p.domains as string[]).slice(0, 3) : [];
        headline = {
          text:
            domains.length > 0
              ? `Opposition sets priorities on ${domains.join(", ")}.`
              : "Opposition refreshes its legislative counter-agenda.",
          href: "/assembly",
        };
        break;
      }
      case "political.organizing": {
        const who =
          (typeof row.targetId === "string" && polMap.get(row.targetId)?.fullName) ||
          (typeof p.politicianId === "string" && polMap.get(String(p.politicianId))?.fullName);
        const actionId = typeof p.actionId === "string" ? p.actionId.replace(/_/g, " ") : "organising";
        if (!who) break;
        headline = {
          text: `${who} pursues ${actionId} between elections.`,
          href: typeof row.targetId === "string" ? `/politicians` : "/agenda",
        };
        break;
      }
      case "npc.commitment_request": {
        const accepted = p.accept === true || p.accepted === true;
        headline = {
          text: accepted
            ? "A political commitment is struck behind the scenes."
            : "A political commitment request is declined.",
          href: "/politicians",
        };
        break;
      }
      default:
        break;
    }

    if (!headline?.text) continue;
    items.push({
      id: String(row.id),
      text: headline.text,
      href: headline.href,
      when: formatWhen(row.createdAt),
    });
    if (items.length >= limit) break;
  }

  const lead = items[0] ?? null;
  const rest = items.slice(1);

  return (
    <section className="lo-card lo-developments">
      <h2 style={{ fontSize: "1.1rem", marginBottom: 10 }}>Recent developments</h2>
      {items.length === 0 ? (
        <p style={{ margin: 0, fontSize: "0.95rem", color: "var(--color-text-muted)" }}>
          No public political developments recorded yet.
        </p>
      ) : (
        <>
          {lead ? (
            <article className="lo-news-lead">
              <p className="lo-eyebrow">Lead story</p>
              <h3>
                {lead.href ? <Link href={lead.href}>{lead.text}</Link> : lead.text}
              </h3>
              {lead.when ? (
                <div className="lo-developments-when">Recorded {lead.when}</div>
              ) : null}
            </article>
          ) : null}
          {rest.length ? (
            <ul className="lo-developments-list">
              {rest.map((item) => (
                <li key={item.id}>
                  {item.href ? <Link href={item.href}>{item.text}</Link> : <span>{item.text}</span>}
                  {item.when ? (
                    <div className="lo-developments-when">Recorded {item.when}</div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
      <p style={{ margin: "12px 0 0", fontSize: "0.85rem" }}>
        Public political record.{" "}
        <Link href="/news">Full chronicle</Link>
        {" · "}
        <Link href="/assembly">Assembly</Link>
        {" · "}
        <Link href="/elections">Elections</Link>
        {" · "}
        <Link href="/history">History</Link>
      </p>
    </section>
  );
}
