import Link from "next/link";
import { asc, eq, gte, isNull, or } from "@lorsain/db/drizzle";
import {
  elections,
  electionWindows,
  parties,
  partyLeadershipContests,
} from "@lorsain/db/schema";
import { GameShell } from "@/components/shell/GameShell";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getDb } from "@/lib/db";
import { getLiveGameDateLabel } from "@/lib/live-world";
import { formatElectionTitle } from "@/lib/display-names";
import { formatRealDateTime, formatRealDeadline } from "@/lib/format-display";

export const dynamic = "force-dynamic";

type EventRow = {
  id: string;
  kind: "election" | "leadership";
  title: string;
  href: string;
  whenLabel: string;
  detail: string;
  sortAt: number;
};

export default async function PoliticalCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const sp = await searchParams;
  const filter = sp.type === "leadership" || sp.type === "election" ? sp.type : "all";
  const account = await getCurrentAccount().catch(() => null);
  const player = account ? await getShellPlayer(account.id, account.username) : null;
  const db = getDb();
  const now = new Date();

  const electionRows = await db
    .select({
      id: elections.id,
      constituencyId: elections.constituencyId,
      status: elections.status,
      title: electionWindows.title,
      filingClosesAt: electionWindows.filingClosesAt,
      votingOpensAt: electionWindows.votingOpensAt,
      votingClosesAt: electionWindows.votingClosesAt,
    })
    .from(elections)
    .leftJoin(electionWindows, eq(electionWindows.electionId, elections.id))
    .where(or(isNull(elections.resolvedAt), gte(electionWindows.votingClosesAt, now)))
    .orderBy(asc(electionWindows.filingClosesAt))
    .limit(80);

  const contestRows = await db
    .select({
      id: partyLeadershipContests.id,
      status: partyLeadershipContests.status,
      reason: partyLeadershipContests.reason,
      closesAt: partyLeadershipContests.closesAt,
      partyName: parties.name,
      partyCanonId: parties.canonId,
    })
    .from(partyLeadershipContests)
    .innerJoin(parties, eq(parties.id, partyLeadershipContests.partyId))
    .where(eq(partyLeadershipContests.status, "open"))
    .orderBy(asc(partyLeadershipContests.closesAt))
    .limit(40);

  const events: EventRow[] = [];
  for (const e of electionRows) {
    const deadline = e.votingClosesAt ?? e.filingClosesAt ?? e.votingOpensAt;
    events.push({
      id: e.id,
      kind: "election",
      title: formatElectionTitle(e.title ?? "Election", e.constituencyId),
      href: `/campaign/${e.id}`,
      whenLabel: deadline
        ? formatRealDeadline(deadline, { withCountdown: true })
        : "Schedule pending",
      detail: `Status: ${e.status}${
        e.filingClosesAt ? ` · filing closes ${formatRealDateTime(e.filingClosesAt)}` : ""
      }`,
      sortAt: deadline ? new Date(deadline).getTime() : Number.MAX_SAFE_INTEGER,
    });
  }
  for (const c of contestRows) {
    events.push({
      id: c.id,
      kind: "leadership",
      title: `${c.partyName} leadership contest`,
      href: `/parties/${c.partyCanonId}?section=leadership`,
      whenLabel: c.closesAt
        ? formatRealDeadline(c.closesAt, { withCountdown: true })
        : "Open contest",
      detail: `Reason: ${c.reason}. Ballots remain blocked while the world is paused or awaiting launch.`,
      sortAt: c.closesAt ? new Date(c.closesAt).getTime() : Number.MAX_SAFE_INTEGER - 1,
    });
  }

  events.sort((a, b) => a.sortAt - b.sortAt);
  const filtered = filter === "all" ? events : events.filter((e) => e.kind === filter);

  return (
    <GameShell gameDateLabel={await getLiveGameDateLabel()} player={player}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Politics</p>
        <h1>Political calendar</h1>
        <p className="lo-page-sub">
          Existing elections and leadership contests with real-world deadlines. Times respect your
          account timezone preference.
        </p>
      </div>

      <div className="lo-party-section-nav" aria-label="Calendar filters">
        <Link
          href="/calendar"
          className={filter === "all" ? "lo-party-section-link is-active" : "lo-party-section-link"}
        >
          All
        </Link>
        <Link
          href="/calendar?type=election"
          className={
            filter === "election" ? "lo-party-section-link is-active" : "lo-party-section-link"
          }
        >
          Elections
        </Link>
        <Link
          href="/calendar?type=leadership"
          className={
            filter === "leadership" ? "lo-party-section-link is-active" : "lo-party-section-link"
          }
        >
          Leadership
        </Link>
      </div>

      {filtered.length === 0 ? (
        <section className="lo-card">
          <p className="lo-muted" style={{ margin: 0 }}>
            No scheduled political deadlines match this filter. Check the{" "}
            <Link href="/elections">electoral calendar</Link> for broader race listings.
          </p>
        </section>
      ) : (
        <ul className="lo-calendar-list">
          {filtered.map((ev) => (
            <li key={`${ev.kind}-${ev.id}`} className="lo-calendar-item">
              <p className="lo-label">{ev.kind === "election" ? "Election" : "Leadership contest"}</p>
              <Link href={ev.href}>
                <strong>{ev.title}</strong>
              </Link>
              <span className="lo-muted">{ev.whenLabel}</span>
              <span className="lo-muted">{ev.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </GameShell>
  );
}
