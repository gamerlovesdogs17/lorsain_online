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
  CANON_SCENARIO,
  NEXT_ASSEMBLY_ELECTION,
  NEXT_PRESIDENTIAL_ELECTION,
  SCENARIO_START_DATE,
} from "@lorsain/content/scenario";
import { getDb } from "@/lib/db";
import { elections, electionWindows } from "@lorsain/db/schema";
import { deriveStatus, MVP_ELECTION_TYPE } from "@/lib/elections";
import { CreateMvpElection } from "@/components/elections/CreateMvpElection";
import { ScheduleNationalElection } from "@/components/elections/ScheduleNationalElection";
import { getCurrentAccount } from "@/lib/auth-session";
import { WORLD_CONFIG } from "@lorsain/content/world-config";

export const dynamic = "force-dynamic";

export default async function ElectionsPage() {
  const daysAsm = daysBetween(SCENARIO_START_DATE, NEXT_ASSEMBLY_ELECTION);
  const daysPres = daysBetween(SCENARIO_START_DATE, NEXT_PRESIDENTIAL_ELECTION);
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
    <GameShell gameDateLabel={formatGameDate(SCENARIO_START_DATE)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Electoral geography</p>
        <h1>Elections</h1>
        <p className="lo-page-sub">
          {CONSTITUENCY_COUNT} STV constituencies · {PROVINCE_COUNT} geographic units · Capital{" "}
          {CANON_COUNTRY.capital}
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>National Assembly cycle</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          Full STV general election across all {WORLD_CONFIG.institutions.constituencyCount}{" "}
          constituencies ({WORLD_CONFIG.institutions.assemblySeats} seats). Scheduling is restricted
          to admins/moderators for the invite-only community.
        </p>
        {account &&
        (account.role === "owner" || account.role === "admin" || account.role === "moderator") ? (
          <ScheduleNationalElection />
        ) : (
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            Contests appear below when a national cycle or by-election is opened.
          </p>
        )}
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Live contests</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          Includes national-cycle races and single-constituency <code>{MVP_ELECTION_TYPE}</code>{" "}
          by-elections. Presidential RCV lives under Executive.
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
                <li key={e.id} style={{ marginBottom: 6 }}>
                  <Link href={`/campaign/${e.id}`}>{e.title}</Link> · {e.constituencyId} · {status}
                  {e.resolvedAt ? " · results published" : ""}
                </li>
              );
            })}
          </ul>
        )}
        {account ? <CreateMvpElection /> : null}
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Calendar</h2>
        <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
          Scenario {CANON_SCENARIO.id} opens {formatGameDate(SCENARIO_START_DATE)}. Next Assembly
          election: {formatGameDate(NEXT_ASSEMBLY_ELECTION)} ({daysAsm} days). Presidential
          election: {formatGameDate(NEXT_PRESIDENTIAL_ELECTION)} ({daysPres} days).
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Electoral map</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          Toggle province (21 units) and STV constituency (48) layers. Boundaries are canonical.
        </p>
        <ElectoralMap />
      </div>

      <div className="lo-card">
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Constituency directory</h2>
        <div className="lo-const-table" role="table" aria-label="STV constituencies">
          <div className="lo-const-head" role="row">
            <span role="columnheader">ID</span>
            <span role="columnheader">District</span>
            <span role="columnheader">Province (plurality)</span>
            <span role="columnheader">Seats</span>
          </div>
          {CANON_CONSTITUENCIES.map((c) => (
            <div key={c.id} className="lo-const-row" role="row">
              <span role="cell">{c.id}</span>
              <span role="cell">{c.district_number}</span>
              <span role="cell">
                {c.plurality_province_name}
                {c.crosses_province_boundaries ? " · crosses" : ""}
              </span>
              <span role="cell">{c.seats}</span>
            </div>
          ))}
        </div>
      </div>
    </GameShell>
  );
}
