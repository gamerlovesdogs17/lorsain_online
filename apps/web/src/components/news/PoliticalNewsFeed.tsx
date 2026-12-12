import Link from "next/link";
import { desc } from "@lorsain/db/drizzle";
import { auditLog } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";

type Headline = { text: string; href?: string };

const PUBLIC_EVENTS = new Set([
  "election.resolved",
  "legislature.bill_introduced",
  "legislature.bill_enacted",
  "executive.minister_appointed",
  "party.leadership_changed",
  "endorsement_created",
  "faction_joined",
  "constitution.amendment_enacted",
  "candidacy.filed",
  "statement_published",
]);

function headlineFor(eventType: string, payload: unknown): Headline | null {
  if (!PUBLIC_EVENTS.has(eventType)) return null;
  const p =
    payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};

  switch (eventType) {
    case "election.resolved": {
      const title = p.title ? String(p.title).replace(/\s*—\s*C\d+\s*$/i, "").trim() : null;
      const id = p.electionId ? String(p.electionId) : null;
      return {
        text: title ? `Election results recorded for ${title}.` : "Election results were recorded.",
        href: id ? `/campaign/${id}` : "/elections",
      };
    }
    case "legislature.bill_introduced": {
      const title = p.title ? String(p.title) : null;
      const id = p.billId ? String(p.billId) : null;
      const sponsor = p.sponsor || p.author || p.introducedByName;
      return {
        text: sponsor
          ? `${String(sponsor)} introduced${title ? ` ${title}` : " legislation"}.`
          : `Legislation introduced${title ? `: ${title}` : ""}.`,
        href: id ? `/assembly/bills/${id}` : "/assembly/bills",
      };
    }
    case "legislature.bill_enacted": {
      const title = p.title ? String(p.title) : null;
      const id = p.billId ? String(p.billId) : null;
      return {
        text: title ? `${title} became law.` : "A bill became law.",
        href: id ? `/assembly/bills/${id}` : "/laws",
      };
    }
    case "executive.minister_appointed": {
      const who = p.ministerName || p.politicianName || p.name;
      const portfolio = p.portfolio || p.portfolioName;
      return {
        text:
          who && portfolio
            ? `${String(who)} was appointed to ${String(portfolio)}.`
            : portfolio
              ? `A cabinet appointment was made for ${String(portfolio)}.`
              : "A cabinet appointment was made.",
        href: "/executive/cabinet",
      };
    }
    case "party.leadership_changed": {
      const party = p.party || p.partyName;
      const who = p.leaderName || p.politicianName;
      return {
        text:
          who && party
            ? `${String(who)} took leadership of ${String(party)}.`
            : party
              ? `Leadership changed in ${String(party)}.`
              : "A party leadership change was recorded.",
        href: "/parties",
      };
    }
    case "endorsement_created": {
      const from = p.fromName || p.from;
      const to = p.toName || p.to;
      return {
        text:
          from && to
            ? `${String(from)} endorsed ${String(to)}.`
            : "A public endorsement was announced.",
        href: to && p.toSlug ? `/politicians/${String(p.toSlug)}` : "/politicians",
      };
    }
    case "faction_joined": {
      const who = p.politicianName || p.name;
      const faction = p.faction || p.factionName;
      return {
        text:
          who && faction
            ? `${String(who)} joined the ${String(faction)} faction.`
            : "A politician joined a party faction.",
        href: "/parties",
      };
    }
    case "constitution.amendment_enacted": {
      const title = p.title ? String(p.title) : null;
      return {
        text: title ? `Constitutional amendment enacted: ${title}.` : "A constitutional amendment was enacted.",
        href: "/constitution/amendments",
      };
    }
    case "candidacy.filed": {
      const who = p.candidateName || p.politicianName || p.name;
      const race = p.election || p.electionTitle || p.constituency;
      return {
        text:
          who && race
            ? `${String(who)} filed to run in ${String(race)}.`
            : who
              ? `${String(who)} filed a candidacy.`
              : "A candidacy was filed.",
        href: p.electionId ? `/campaign/${String(p.electionId)}` : "/elections",
      };
    }
    case "statement_published": {
      const author = p.author || p.authorName;
      const slug = p.authorSlug;
      return {
        text: author ? `${String(author)} published a political statement.` : "A political statement was published.",
        href: slug ? `/politicians/${String(slug)}` : "/politicians",
      };
    }
    default:
      return null;
  }
}

function formatWhen(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 16).replace("T", " ");
}

export async function PoliticalNewsFeed({ limit = 10 }: { limit?: number }) {
  const rows = await getDb()
    .select({
      id: auditLog.id,
      eventType: auditLog.eventType,
      payload: auditLog.payload,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .orderBy(desc(auditLog.createdAt))
    .limit(Math.max(limit * 4, 40));

  const items: { id: string; text: string; when: string; href?: string }[] = [];
  for (const row of rows) {
    const headline = headlineFor(row.eventType, row.payload);
    if (!headline) continue;
    items.push({
      id: String(row.id),
      text: headline.text,
      href: headline.href,
      when: formatWhen(row.createdAt),
    });
    if (items.length >= limit) break;
  }

  return (
    <section className="lo-card lo-developments">
      <h2 style={{ fontSize: "1rem", marginBottom: 10 }}>Recent developments</h2>
      {items.length === 0 ? (
        <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          No public political developments recorded yet.
        </p>
      ) : (
        <ul className="lo-developments-list">
          {items.map((item) => (
            <li key={item.id}>
              {item.href ? <Link href={item.href}>{item.text}</Link> : <span>{item.text}</span>}
              {item.when ? (
                <div className="lo-developments-when">Recorded {item.when} UTC</div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <p style={{ margin: "12px 0 0", fontSize: "0.8rem" }}>
        Public political record.{" "}
        <Link href="/assembly">Assembly</Link>
        {" · "}
        <Link href="/elections">Elections</Link>
        {" · "}
        <Link href="/history">History</Link>
      </p>
    </section>
  );
}
