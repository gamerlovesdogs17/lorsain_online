import Link from "next/link";
import { desc, eq } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { ElectoralMap } from "@/components/maps/ElectoralMap";
import {
  CANON_CONSTITUENCIES,
  CANON_COUNTRY,
  PROVINCE_COUNT,
  CONSTITUENCY_COUNT,
} from "@lorsain/content/geography";
import { formatGameDate, daysBetween } from "@lorsain/sim-core";
import {
  NEXT_ASSEMBLY_ELECTION,
  NEXT_PRESIDENTIAL_ELECTION,
} from "@lorsain/content/scenario";
import { getDb } from "@/lib/db";
import { elections, electionWindows } from "@lorsain/db/schema";
import { deriveStatus } from "@/lib/elections";
import { ScheduleNationalElection } from "@/components/elections/ScheduleNationalElection";
import { getCurrentAccount } from "@/lib/auth-session";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { getLiveGameDate } from "@/lib/live-world";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";
import { isAdminRole } from "@lorsain/db/services/admin";

export const dynamic = "force-dynamic";

function statusLabel(status: string): string {
  return status.replaceAll("_", " ");
}

function formatRealInstant(value: Date | string | null | undefined): string {
  if (!value) return "not set";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "not set";
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export default async function ElectionsPage() {
  const gameDate = await getLiveGameDate();
  const daysAsm = daysBetween(gameDate, NEXT_ASSEMBLY_ELECTION);
  const daysPres = daysBetween(gameDate, NEXT_PRESIDENTIAL_ELECTION);
  const account = await getCurrentAccount().catch(() => null);
  const db = getDb();

  const live = await db
    .select({
      id: elections.id,
      status: elections.status,
      constituencyId: elections.constituencyId,
      resolvedAt: elections.resolvedAt,
      title: electionWindows.title,
      seats: electionWindows.seats,
      filingOpensAt: electionWindows.filingOpensAt,
      filingClosesAt: electionWindows.filingClosesAt,
      campaignOpensAt: electionWindows.campaignOpensAt,
      campaignClosesAt: electionWindows.campaignClosesAt,
      votingOpensAt: electionWindows.votingOpensAt,
      votingClosesAt: electionWindows.votingClosesAt,
    })
    .from(elections)
    .innerJoin(electionWindows, eq(elections.id, electionWindows.electionId))
    .orderBy(desc(elections.scheduledAt))
    .limit(20);

  return (
    <GameShell gameDateLabel={formatGameDate(gameDate)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Elections</p>
        <h1>Electoral calendar</h1>
        <p className="lo-page-sub">
          {CONSTITUENCY_COUNT} Assembly constituencies across {PROVINCE_COUNT} regions. Capital{" "}
          {CANON_COUNTRY.capital}.{" "}
          <Link href="/elections/polling">Polling desk</Link>
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>National Assembly general election</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          Full STV contest across all {WORLD_CONFIG.institutions.constituencyCount} constituencies (
          {WORLD_CONFIG.institutions.assemblySeats} seats).
        </p>
        {account && isAdminRole(account.role) ? (
          <ScheduleNationalElection />
        ) : (
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            Contests appear below when a national cycle or by-election is opened.
          </p>
        )}
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Open contests</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          National races and single-constituency by-elections. Presidential contests are listed under
          Executive. Real-world filing and voting windows are shown in UTC.
        </p>
        {live.length === 0 ? (
          <p style={{ margin: "0 0 12px", color: "var(--color-text-muted)" }}>No contests opened yet.</p>
        ) : (
          <ul style={{ margin: "0 0 12px", paddingLeft: 18 }}>
            {live.map((e) => {
              const status = e.resolvedAt
                ? "resolved"
                : deriveStatus({
                    electionId: e.id,
                    filingOpensAt: e.filingOpensAt,
                    filingClosesAt: e.filingClosesAt,
                    campaignOpensAt: e.campaignOpensAt,
                    campaignClosesAt: e.campaignClosesAt,
                    votingOpensAt: e.votingOpensAt,
                    votingClosesAt: e.votingClosesAt,
                    title: e.title,
                    seats: e.seats,
                  });
              return (
                <li key={e.id} style={{ marginBottom: 8 }}>
                  <Link href={`/campaign/${e.id}`}>{e.title}</Link>
                  <div style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                    {e.constituencyId
                      ? constituencyDisplayName(e.constituencyId)
                      : "National contest"}{" "}
                    · {statusLabel(status)}
                    {e.resolvedAt ? " · results published" : ""}
                    {!e.resolvedAt ? ` · voting closes ${formatRealInstant(e.votingClosesAt)}` : ""}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>In-game calendar</h2>
        <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
          Current date {formatGameDate(gameDate)}. Next scheduled Assembly election{" "}
          {formatGameDate(NEXT_ASSEMBLY_ELECTION)} ({daysAsm} in-game days). Presidential election{" "}
          {formatGameDate(NEXT_PRESIDENTIAL_ELECTION)} ({daysPres} in-game days).
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Electoral map</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          Toggle provinces and Assembly constituencies.
        </p>
        <ElectoralMap />
      </div>

      <div className="lo-card">
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Constituency directory</h2>
        <div className="lo-const-table" role="table" aria-label="Assembly constituencies">
          <div className="lo-const-head" role="row">
            <span role="columnheader">Constituency</span>
            <span role="columnheader">Seats</span>
            <span role="columnheader">Home province</span>
          </div>
          {CANON_CONSTITUENCIES.map((c) => (
            <div key={c.id} className="lo-const-row" role="row">
              <span role="cell">{c.name}</span>
              <span role="cell">{c.seats}</span>
              <span role="cell">{c.plurality_province_name}</span>
            </div>
          ))}
        </div>
      </div>
    </GameShell>
  );
}
