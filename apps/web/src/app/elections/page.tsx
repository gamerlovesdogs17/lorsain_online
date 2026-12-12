import Link from "next/link";
import { desc, eq } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { ElectionsMapNav } from "@/components/elections/ElectionsMapNav";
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
import { getShellPlayer } from "@/lib/owned-politician";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { getLiveGameDate } from "@/lib/live-world";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";
import { isAdminRole } from "@lorsain/db/services/admin";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ constituency?: string; province?: string; cycle?: string; q?: string }>;

function statusLabel(status: string): string {
  return status.replaceAll("_", " ");
}

function formatRealInstant(value: Date | string | null | undefined): string {
  if (!value) return "not set";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "not set";
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function raceTitle(constituencyId: string | null, rawTitle: string): string {
  if (constituencyId) return constituencyDisplayName(constituencyId);
  return rawTitle.replace(/\s* - \s*C\d+\s*$/i, "").trim() || rawTitle;
}

export default async function ElectionsPage({ searchParams }: { searchParams?: SearchParams }) {
  const sp = (await searchParams) ?? {};
  const gameDate = await getLiveGameDate();
  const daysAsm = daysBetween(gameDate, NEXT_ASSEMBLY_ELECTION);
  const daysPres = daysBetween(gameDate, NEXT_PRESIDENTIAL_ELECTION);
  const account = await getCurrentAccount().catch(() => null);
  const player = account ? await getShellPlayer(account.id, account.username) : null;
  const db = getDb();

  const live = await db
    .select({
      id: elections.id,
      status: elections.status,
      constituencyId: elections.constituencyId,
      resolvedAt: elections.resolvedAt,
      resultSummary: elections.resultSummary,
      electionType: elections.electionType,
      title: electionWindows.title,
      seats: electionWindows.seats,
      filingOpensAt: electionWindows.filingOpensAt,
      filingClosesAt: electionWindows.filingClosesAt,
      campaignOpensAt: electionWindows.campaignOpensAt,
      campaignClosesAt: electionWindows.campaignClosesAt,
      votingOpensAt: electionWindows.votingOpensAt,
      votingClosesAt: electionWindows.votingClosesAt,
      scheduledAt: elections.scheduledAt,
    })
    .from(elections)
    .innerJoin(electionWindows, eq(elections.id, electionWindows.electionId))
    .orderBy(desc(elections.scheduledAt))
    .limit(500);

  type Race = (typeof live)[number] & { cycleId: string | null };
  const races: Race[] = live.map((e) => {
    const summary =
      e.resultSummary && typeof e.resultSummary === "object"
        ? (e.resultSummary as Record<string, unknown>)
        : {};
    const cycleId = typeof summary.nationalCycleId === "string" ? summary.nationalCycleId : null;
    return { ...e, cycleId };
  });

  const filterConstituency = sp.constituency?.trim() || null;
  const filterProvince = sp.province?.trim() || null;
  const filterCycle = sp.cycle?.trim() || null;
  const filterQ = sp.q?.trim().toLowerCase() || null;

  let filtered = races;
  if (filterCycle) filtered = filtered.filter((r) => r.cycleId === filterCycle);
  if (filterConstituency) {
    filtered = filtered.filter((r) => r.constituencyId === filterConstituency);
  }
  if (filterProvince) {
    const ids = new Set(
      CANON_CONSTITUENCIES.filter((c) => c.plurality_province_id === filterProvince).map((c) => c.id),
    );
    filtered = filtered.filter((r) => r.constituencyId && ids.has(r.constituencyId));
  }
  if (filterQ) {
    filtered = filtered.filter((r) => {
      const label = raceTitle(r.constituencyId, r.title).toLowerCase();
      return label.includes(filterQ) || (r.constituencyId ?? "").toLowerCase().includes(filterQ);
    });
  }

  const cycles = new Map<
    string,
    { cycleId: string; races: Race[]; openedAt: Date | null; resolvedCount: number }
  >();
  for (const r of races) {
    if (!r.cycleId) continue;
    const cur = cycles.get(r.cycleId) ?? {
      cycleId: r.cycleId,
      races: [],
      openedAt: r.scheduledAt,
      resolvedCount: 0,
    };
    cur.races.push(r);
    if (r.resolvedAt) cur.resolvedCount += 1;
    if (r.scheduledAt && (!cur.openedAt || r.scheduledAt < cur.openedAt)) cur.openedAt = r.scheduledAt;
    cycles.set(r.cycleId, cur);
  }
  const cycleList = [...cycles.values()].sort((a, b) => {
    const at = a.openedAt?.getTime() ?? 0;
    const bt = b.openedAt?.getTime() ?? 0;
    return bt - at;
  });

  const orphanRaces = filtered.filter((r) => !r.cycleId);
  const activeCycleId = filterCycle || cycleList[0]?.cycleId || null;
  const activeCycle = activeCycleId ? cycles.get(activeCycleId) : null;
  const cycleRaces = (activeCycle?.races ?? []).filter((r) => {
    if (filterConstituency && r.constituencyId !== filterConstituency) return false;
    if (filterQ) {
      const label = raceTitle(r.constituencyId, r.title).toLowerCase();
      if (!label.includes(filterQ)) return false;
    }
    return true;
  });

  const raceByConstituency: Record<string, string> = {};
  for (const r of races) {
    if (r.constituencyId && !r.resolvedAt) raceByConstituency[r.constituencyId] = r.id;
  }

  const homeConstituencyId = player?.homeConstituencyId ?? null;
  const homeRaceId = homeConstituencyId ? raceByConstituency[homeConstituencyId] : null;
  const stageSample = cycleRaces[0];
  const nationalStage = stageSample
    ? stageSample.resolvedAt
      ? "resolved"
      : deriveStatus({
          electionId: stageSample.id,
          filingOpensAt: stageSample.filingOpensAt,
          filingClosesAt: stageSample.filingClosesAt,
          campaignOpensAt: stageSample.campaignOpensAt,
          campaignClosesAt: stageSample.campaignClosesAt,
          votingOpensAt: stageSample.votingOpensAt,
          votingClosesAt: stageSample.votingClosesAt,
          title: stageSample.title,
          seats: stageSample.seats,
        })
    : null;

  return (
    <GameShell gameDateLabel={formatGameDate(gameDate)} player={player}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Elections</p>
        <h1>Electoral calendar</h1>
        <p className="lo-page-sub">
          {CONSTITUENCY_COUNT} Assembly constituencies across {PROVINCE_COUNT} regions. Capital{" "}
          {CANON_COUNTRY.capital}.{" "}
          <Link href="/elections/polling">Polling desk</Link>
          {" · "}
          <Link href="/executive/campaigns">Presidential campaigns</Link>
        </p>
      </div>

      {homeConstituencyId ? (
        <div className="lo-deadline-alert" role="status">
          Your home constituency: <strong>{constituencyDisplayName(homeConstituencyId)}</strong>
          {homeRaceId ? (
            <>
              {" · "}
              <Link href={`/campaign/${homeRaceId}`}>Open your home race</Link>
            </>
          ) : (
            " · no open race there yet"
          )}
        </div>
      ) : null}

      {activeCycle && nationalStage ? (
        <div className="lo-election-stage">
          <span>
            National cycle stage: <strong>{statusLabel(nationalStage)}</strong>
          </span>
          <span>
            Races: <strong>{activeCycle.races.length}</strong> / {CONSTITUENCY_COUNT}
          </span>
          {stageSample?.filingClosesAt ? (
            <span>Filing closes {formatRealInstant(stageSample.filingClosesAt)}</span>
          ) : null}
          {stageSample?.votingClosesAt && !stageSample.resolvedAt ? (
            <span>Voting closes {formatRealInstant(stageSample.votingClosesAt)}</span>
          ) : null}
        </div>
      ) : null}

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>National Assembly general election</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          One national event opens {WORLD_CONFIG.institutions.constituencyCount} constituency races (
          {WORLD_CONFIG.institutions.assemblySeats} seats, STV).
        </p>
        {account && isAdminRole(account.role) ? (
          <ScheduleNationalElection />
        ) : (
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            Contests appear below when a national cycle or by-election is opened.
          </p>
        )}
      </div>

      {cycleList.length > 0 ? (
        <div className="lo-card" style={{ marginBottom: 16 }}>
          <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>National cycles</h2>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {cycleList.map((c) => {
              const stage =
                c.resolvedCount === c.races.length
                  ? "resolved"
                  : c.resolvedCount > 0
                    ? "partial results"
                    : "open";
              const missing = CONSTITUENCY_COUNT - c.races.length;
              return (
                <li key={c.cycleId} style={{ marginBottom: 8 }}>
                  <Link href={`/elections?cycle=${encodeURIComponent(c.cycleId)}`}>
                    National Assembly general election
                  </Link>
                  <div style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                    {c.races.length} of {CONSTITUENCY_COUNT} constituency races · {statusLabel(stage)}
                    {missing > 0 ? ` · ${missing} constituencies not yet scheduled` : ""}
                    {c.openedAt ? ` · opened ${formatRealInstant(c.openedAt)}` : ""}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {activeCycle ? (
        <div className="lo-card" style={{ marginBottom: 16 }}>
          <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>
            Constituency races
            {activeCycleId ? " in selected national cycle" : ""}
          </h2>
          <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            {cycleRaces.length} races shown. Every constituency in the cycle is listed  -  use search or
            the map to jump to a seat.
          </p>
          <form method="get" className="lo-election-filters" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {activeCycleId ? <input type="hidden" name="cycle" value={activeCycleId} /> : null}
            <input
              className="lo-input"
              name="q"
              defaultValue={sp.q ?? ""}
              placeholder="Search constituency…"
              aria-label="Search constituency"
              style={{ flex: "1 1 180px", minWidth: 0 }}
            />
            <button type="submit" className="lo-btn lo-btn-ghost lo-btn-compact">
              Filter
            </button>
            <Link href="/elections" className="lo-btn lo-btn-ghost lo-btn-compact">
              Clear
            </Link>
          </form>
          {cycleRaces.length === 0 ? (
            <p style={{ margin: 0, color: "var(--color-text-muted)" }}>No races match this filter.</p>
          ) : (
            <div className="lo-const-table" role="table" aria-label="Constituency races">
              <div className="lo-const-head" role="row">
                <span role="columnheader">Constituency</span>
                <span role="columnheader">Seats</span>
                <span role="columnheader">Stage</span>
                <span role="columnheader">Voting closes</span>
              </div>
              {cycleRaces.map((e) => {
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
                  <div key={e.id} className="lo-const-row" role="row">
                    <span role="cell">
                      <Link href={`/campaign/${e.id}`}>{raceTitle(e.constituencyId, e.title)}</Link>
                    </span>
                    <span role="cell">{e.seats}</span>
                    <span role="cell">{statusLabel(status)}</span>
                    <span role="cell">{e.resolvedAt ? " - " : formatRealInstant(e.votingClosesAt)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {orphanRaces.length > 0 ? (
        <div className="lo-card" style={{ marginBottom: 16 }}>
          <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Other contests</h2>
          <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            By-elections and contests outside a national cycle. Presidential races are under{" "}
            <Link href="/executive/campaigns">Executive campaigns</Link>.
          </p>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {orphanRaces.map((e) => {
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
                  <Link href={`/campaign/${e.id}`}>{raceTitle(e.constituencyId, e.title)}</Link>
                  <div style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                    {statusLabel(status)}
                    {!e.resolvedAt ? ` · voting closes ${formatRealInstant(e.votingClosesAt)}` : " · results published"}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {cycleList.length === 0 && orphanRaces.length === 0 ? (
        <div className="lo-card" style={{ marginBottom: 16 }}>
          <p style={{ margin: 0, color: "var(--color-text-muted)" }}>No contests opened yet.</p>
        </div>
      ) : null}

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
          Select a constituency to open its race when a contest is live, or filter the directory.
        </p>
        <ElectionsMapNav raceByConstituency={raceByConstituency} />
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
