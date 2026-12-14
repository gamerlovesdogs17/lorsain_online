import Link from "next/link";
import { desc, eq, inArray } from "@lorsain/db/drizzle";
import {
  auditLog,
  bills,
  elections,
  electionWindows,
  parties,
  politicians,
  worldState,
} from "@lorsain/db/schema";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";
import { getDb } from "@/lib/db";
import {
  formatGameDate,
  newsDedupeKey,
  rankNewsCandidates,
  shouldPublishNewsEvent,
} from "@lorsain/sim-core";
import { labelGameCalendar } from "@/lib/format-display";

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

function formatTerenaWhen(gameDate: string): string {
  // Public Chronicle uses fictional Terena chronology — not real-world capture time.
  return labelGameCalendar(formatGameDate(gameDate));
}

export async function PoliticalNewsFeed({ limit = 10 }: { limit?: number }) {
  const db = getDb();
  const ws = await db.select({ gameDate: worldState.gameDate }).from(worldState).limit(1);
  const gameDate = ws[0]?.gameDate ?? SCENARIO_START_DATE;
  const terenaWhen = formatTerenaWhen(gameDate);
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

  type NewsItem = {
    id: string;
    text: string;
    when: string;
    href?: string;
    eventType: string;
    category: "national" | "government" | "assembly" | "party" | "campaign" | "routine";
    summary?: string;
  };

  function categorize(eventType: string): NewsItem["category"] {
    if (eventType.startsWith("election.") || eventType.includes("candidacy") || eventType === "npc.career_filing")
      return "campaign";
    if (eventType.startsWith("legislature.") || eventType.startsWith("constitution.")) return "assembly";
    if (eventType.startsWith("executive.") || eventType.startsWith("government.") || eventType.startsWith("opposition."))
      return "government";
    if (
      eventType.includes("leadership") ||
      eventType.startsWith("party.") ||
      eventType === "faction_joined"
    )
      return "party";
    if (eventType.includes("endorsement") || eventType === "political.organizing" || eventType === "npc.commitment_request")
      return "routine";
    return "national";
  }

  function significance(eventType: string): string | undefined {
    switch (eventType) {
      case "legislature.bill_introduced":
        return "A new proposal enters the Assembly record and may shape the legislative calendar.";
      case "legislature.bill_enacted":
        return "Enacted law changes the statutory framework of the republic.";
      case "executive.minister_appointed":
        return "Cabinet composition affects how ministries execute government policy.";
      case "election.resolved":
        return "Electoral outcomes reshape representation and political leverage.";
      case "party.leadership_changed":
      case "leadership_contest_resolved":
        return "Party leadership steers caucus priorities and public positioning.";
      default:
        return undefined;
    }
  }

  // Enrich endorsements that only store endorsementId  -  skip if we cannot name parties
  const items: NewsItem[] = [];
  const ranked = rankNewsCandidates(
    rows.filter((r) => INTERESTING.has(r.eventType) && shouldPublishNewsEvent(r.eventType)),
  );
  const seen = new Set<string>();

  for (const row of ranked) {
    if (!INTERESTING.has(row.eventType) || !shouldPublishNewsEvent(row.eventType)) continue;
    const dayBucket = gameDate;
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
      when: terenaWhen,
      eventType: row.eventType,
      category: categorize(row.eventType),
      summary: significance(row.eventType),
    });
    if (items.length >= limit * 2) break;
  }

  // Prefer a non-routine item as lead when available.
  const leadIdx = Math.max(
    0,
    items.findIndex((i) => i.category !== "routine"),
  );
  const lead = items[leadIdx] ?? items[0] ?? null;
  const afterLead = items.filter((i) => i.id !== lead?.id);

  const endorsementPool = afterLead.filter(
    (i) => i.eventType === "endorsement_created" || i.eventType === "npc.endorsement",
  );
  const endorsementRoundup =
    endorsementPool.length >= 3
      ? {
          count: endorsementPool.length,
          samples: endorsementPool.slice(0, 4),
        }
      : null;
  const skipIds = new Set(
    endorsementRoundup ? endorsementPool.map((i) => i.id) : [],
  );
  const secondary = afterLead.filter((i) => !skipIds.has(i.id)).slice(0, Math.max(limit - 1, 8));

  const categoryLabel: Record<NewsItem["category"], string> = {
    national: "National",
    government: "Government",
    assembly: "Assembly",
    party: "Parties",
    campaign: "Elections",
    routine: "Briefing",
  };

  return (
    <section className="lo-chronicle-edition" aria-label="Chronicle edition">
      <header className="lo-chronicle-dateline">
        <span>{terenaWhen}</span>
        <span className="lo-muted"> · Public political record</span>
      </header>
      {items.length === 0 ? (
        <div className="lo-chronicle-empty">
          <p style={{ margin: 0, fontSize: "0.95rem" }}>
            The Chronicle has no new public developments for this edition. Historical context remains
            available through the Assembly, parties, and national statistics.
          </p>
          <p className="lo-meta" style={{ marginTop: 12 }}>
            <Link href="/history">Historical record</Link>
            {" · "}
            <Link href="/assembly">Assembly</Link>
            {" · "}
            <Link href="/statistics">Statistics</Link>
          </p>
        </div>
      ) : (
        <div className="lo-chronicle-grid">
          {lead ? (
            <article className="lo-chronicle-lead">
              <p className="lo-eyebrow">{categoryLabel[lead.category]} · Lead</p>
              <h2>
                {lead.href ? <Link href={lead.href}>{lead.text}</Link> : lead.text}
              </h2>
              {lead.summary ? <p className="lo-chronicle-dek">{lead.summary}</p> : null}
              <div className="lo-developments-when">{lead.when}</div>
            </article>
          ) : null}

          <div className="lo-chronicle-secondary">
            <h3 className="lo-chronicle-rail-title">Secondary developments</h3>
            <ul className="lo-chronicle-secondary-list">
              {secondary.map((item) => (
                <li key={item.id}>
                  <span className="lo-chronicle-kicker">{categoryLabel[item.category]}</span>
                  <div>
                    {item.href ? <Link href={item.href}>{item.text}</Link> : <span>{item.text}</span>}
                    {item.summary && item.category !== "routine" ? (
                      <p className="lo-chronicle-brief">{item.summary}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>

            {endorsementRoundup ? (
              <aside className="lo-chronicle-roundup">
                <h4>Political endorsements · roundup</h4>
                <p className="lo-muted" style={{ marginTop: 0 }}>
                  {endorsementRoundup.count} related public endorsements were recorded. Selected
                  notices:
                </p>
                <ul>
                  {endorsementRoundup.samples.map((s) => (
                    <li key={s.id}>
                      {s.href ? <Link href={s.href}>{s.text}</Link> : s.text}
                    </li>
                  ))}
                </ul>
              </aside>
            ) : null}
          </div>
        </div>
      )}
      <p style={{ margin: "16px 0 0", fontSize: "0.85rem" }}>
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
