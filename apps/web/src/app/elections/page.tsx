import Link from "next/link";
import { and, desc, eq, isNull } from "@lorsain/db/drizzle";
import { GameShell } from "@/components/shell/GameShell";
import { ElectionsMapNav } from "@/components/elections/ElectionsMapNav";
import {
  CANON_CONSTITUENCIES,
  CANON_COUNTRY,
  PROVINCE_COUNT,
  CONSTITUENCY_COUNT,
  getConstituency,
} from "@lorsain/content/geography";
import { formatGameDate, daysBetween } from "@lorsain/sim-core";
import {
  NEXT_ASSEMBLY_ELECTION,
  NEXT_PRESIDENTIAL_ELECTION,
} from "@lorsain/content/scenario";
import { getDb } from "@/lib/db";
import { accounts, assemblySeats, elections, electionWindows, parties } from "@lorsain/db/schema";
import { deriveStatus } from "@/lib/elections";
import { ScheduleNationalElection } from "@/components/elections/ScheduleNationalElection";
import { ElectionStageTrack } from "@/components/elections/ElectionStageTrack";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getLiveGameDate } from "@/lib/live-world";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";
import { isAdminRole } from "@lorsain/db/services/admin";
import { formatElectionStage, formatRealDateTime } from "@/lib/format-display";
import { showAdminControlsFromSettings } from "@/lib/admin-ui-preference";
import { formatElectionTitle } from "@/lib/display-names";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ constituency?: string; province?: string; cycle?: string; q?: string }>;

function statusLabel(status: string): string {
  return formatElectionStage(status);
}

function formatRealInstant(value: Date | string | null | undefined): string {
  if (!value) return "not set";
  const formatted = formatRealDateTime(value);
  return formatted === "—" ? "not set" : formatted;
}

function raceTitle(constituencyId: string | null, rawTitle: string): string {
  return formatElectionTitle(rawTitle, constituencyId);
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
  const stageSample = cycleRaces[0] ?? activeCycle?.races[0];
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

  const stageOrder = ["filing", "campaign", "voting", "resolved"] as const;
  function stageIndex(status: string | null): number {
    if (!status) return -1;
    if (status === "resolved" || status === "results") return 3;
    if (status.includes("vot")) return 2;
    if (status.includes("campaign")) return 1;
    if (status.includes("fil")) return 0;
    return 0;
  }
  const activeStageIdx = stageIndex(nationalStage);

  // Public choropleth: plurality of sitting seats by party color
  const seatPartyRows = await db
    .select({
      constituencyId: assemblySeats.constituencyId,
      color: parties.colorHex,
      short: parties.shortName,
    })
    .from(assemblySeats)
    .leftJoin(parties, eq(assemblySeats.partyId, parties.id))
    .where(and(isNull(assemblySeats.vacatedAt)));
  const colorTallies = new Map<string, Map<string, { n: number; color: string; short: string }>>();
  for (const row of seatPartyRows) {
    if (!row.constituencyId || !row.color) continue;
    const bag = colorTallies.get(row.constituencyId) ?? new Map();
    const cur = bag.get(row.color) ?? { n: 0, color: row.color, short: row.short ?? "" };
    cur.n += 1;
    bag.set(row.color, cur);
    colorTallies.set(row.constituencyId, bag);
  }
  const fillById: Record<string, string> = {};
  const legendMap = new Map<string, string>();
  for (const [cid, bag] of colorTallies) {
    let best: { n: number; color: string; short: string } | null = null;
    for (const v of bag.values()) {
      if (!best || v.n > best.n) best = v;
    }
    if (best) {
      fillById[cid] = best.color;
      if (best.short) legendMap.set(best.short, best.color);
    }
  }

  // Province-layer fills: seat-weighted plurality using each constituency's
  // plurality province (documented approximation when boundaries cross).
  const provinceTallies = new Map<string, Map<string, { n: number; color: string; short: string }>>();
  for (const row of seatPartyRows) {
    if (!row.constituencyId || !row.color) continue;
    const c = getConstituency(row.constituencyId);
    const pid = c?.plurality_province_id;
    if (!pid) continue;
    const weight = Math.max(1, c?.seats ?? 1);
    const bag = provinceTallies.get(pid) ?? new Map();
    const cur = bag.get(row.color) ?? { n: 0, color: row.color, short: row.short ?? "" };
    cur.n += weight;
    bag.set(row.color, cur);
    provinceTallies.set(pid, bag);
  }
  for (const [pid, bag] of provinceTallies) {
    let best: { n: number; color: string; short: string } | null = null;
    for (const v of bag.values()) {
      if (!best || v.n > best.n) best = v;
    }
    if (best) {
      fillById[pid] = best.color;
      if (best.short) legendMap.set(best.short, best.color);
    }
  }

  const legend = [...legendMap.entries()].slice(0, 8).map(([label, color]) => ({ label, color }));

  let showAdminChrome = false;
  if (account && isAdminRole(account.role)) {
    const [settingsRow] = await db
      .select({ settings: accounts.settings })
      .from(accounts)
      .where(eq(accounts.id, account.id))
      .limit(1);
    showAdminChrome = showAdminControlsFromSettings(settingsRow?.settings);
  }

  const selectedConstituency = filterConstituency;
  const selectedRace =
    selectedConstituency && raceByConstituency[selectedConstituency]
      ? races.find((r) => r.id === raceByConstituency[selectedConstituency])
      : null;

  return (
    <GameShell gameDateLabel={formatGameDate(gameDate)} player={player}>
      <div className="lo-inst-banner" data-institution="elections">
        <div>
          <p className="lo-eyebrow">Elections</p>
          <h1>National electoral map</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            {CONSTITUENCY_COUNT} constituencies · {PROVINCE_COUNT} regions · {CANON_COUNTRY.capital}
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <Link href="/elections/polling" className="lo-btn lo-btn-ghost lo-btn-compact">
            Polling
          </Link>
          <Link href="/executive/campaigns" className="lo-btn lo-btn-ghost lo-btn-compact">
            Presidential
          </Link>
        </div>
      </div>

      {homeConstituencyId ? (
        <div className="lo-deadline-alert" role="status">
          Home seat: <strong>{constituencyDisplayName(homeConstituencyId)}</strong>
          {homeRaceId ? (
            <>
              {" · "}
              <Link href={`/campaign/${homeRaceId}`}>Open your race</Link>
            </>
          ) : (
            " · no open race yet"
          )}
        </div>
      ) : null}

      <ElectionStageTrack
        status={stageOrder[activeStageIdx] ?? "filing"}
        stages={stageOrder}
        label="National election stage"
      />

      {stageSample ? (
        <p className="lo-meta" style={{ marginTop: -8, marginBottom: 14 }}>
          Shared deadlines: filing closes {formatRealInstant(stageSample.filingClosesAt)} · voting
          closes {formatRealInstant(stageSample.votingClosesAt)} ·{" "}
          {activeCycle ? `${activeCycle.races.length}/${CONSTITUENCY_COUNT} races` : "no cycle"}
        </p>
      ) : null}

      {showAdminChrome ? (
        <div className="lo-card" style={{ marginBottom: 16 }}>
          <ScheduleNationalElection />
        </div>
      ) : null}

      <div className="lo-election-workspace">
        <section className="lo-card">
          <h2 style={{ marginBottom: 8 }}>Map</h2>
          <p className="lo-meta" style={{ marginTop: 0 }}>
            Colored by sitting Assembly plurality. Constituency view uses seat plurality;
            province view aggregates seats by plurality province (seat-weighted). Select a
            district to open its race.
          </p>
          <ElectionsMapNav
            raceByConstituency={raceByConstituency}
            fillById={fillById}
            legend={legend}
          />
        </section>

        <aside className="lo-card">
          <h2 style={{ marginBottom: 8 }}>Selected race</h2>
          {selectedConstituency ? (
            <>
              <p style={{ margin: "0 0 8px", fontWeight: 600 }}>
                {constituencyDisplayName(selectedConstituency)}
              </p>
              {selectedRace ? (
                <p className="lo-meta">
                  <Link href={`/campaign/${selectedRace.id}`}>Open campaign desk</Link>
                </p>
              ) : (
                <p className="lo-meta">No live contest for this seat in the current filter.</p>
              )}
            </>
          ) : (
            <p className="lo-meta">Choose a constituency on the map or search below.</p>
          )}

          <form method="get" style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "14px 0" }}>
            {activeCycleId ? <input type="hidden" name="cycle" value={activeCycleId} /> : null}
            <input
              className="lo-input"
              name="q"
              defaultValue={sp.q ?? ""}
              placeholder="Search constituency…"
              aria-label="Search constituency"
              style={{ flex: "1 1 140px", minWidth: 0 }}
            />
            <button type="submit" className="lo-btn lo-btn-ghost lo-btn-compact">
              Filter
            </button>
          </form>

          {cycleList.length > 0 ? (
            <div style={{ marginBottom: 12 }}>
              <p className="lo-label">Cycles</p>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: "0.88rem" }}>
                {cycleList.slice(0, 4).map((c) => (
                  <li key={c.cycleId}>
                    <Link href={`/elections?cycle=${encodeURIComponent(c.cycleId)}`}>
                      {c.races.length}/{CONSTITUENCY_COUNT} races
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="lo-meta" style={{ marginBottom: 8 }}>
            Calendar: Assembly {formatGameDate(NEXT_ASSEMBLY_ELECTION)} ({daysAsm}d) · Presidential{" "}
            {formatGameDate(NEXT_PRESIDENTIAL_ELECTION)} ({daysPres}d)
          </p>
        </aside>
      </div>

      {activeCycle ? (
        <div className="lo-card" style={{ marginBottom: 16 }}>
          <h2 style={{ marginBottom: 10 }}>Constituency races</h2>
          {cycleRaces.length === 0 ? (
            <p className="lo-meta">No races match this filter.</p>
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
                    <span role="cell" className="lo-num">
                      {e.seats}
                    </span>
                    <span role="cell">{statusLabel(status)}</span>
                    <span role="cell" className="lo-num">
                      {e.resolvedAt ? "-" : formatRealInstant(e.votingClosesAt)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {orphanRaces.length > 0 ? (
        <div className="lo-card" style={{ marginBottom: 16 }}>
          <h2 style={{ marginBottom: 8 }}>Other contests</h2>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {orphanRaces.slice(0, 40).map((e) => (
              <li key={e.id}>
                <Link href={`/campaign/${e.id}`}>{raceTitle(e.constituencyId, e.title)}</Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <details className="lo-card">
        <summary style={{ cursor: "pointer", fontWeight: 600 }}>
          Full constituency directory ({CONSTITUENCY_COUNT})
        </summary>
        <div className="lo-const-table" role="table" aria-label="Assembly constituencies" style={{ marginTop: 12 }}>
          <div className="lo-const-head" role="row">
            <span role="columnheader">Constituency</span>
            <span role="columnheader">Seats</span>
            <span role="columnheader">Home province</span>
            <span role="columnheader"> </span>
          </div>
          {CANON_CONSTITUENCIES.map((c) => (
            <div key={c.id} className="lo-const-row" role="row">
              <span role="cell">
                <Link href={`/elections?constituency=${encodeURIComponent(c.id)}`}>{c.name}</Link>
              </span>
              <span role="cell" className="lo-num">
                {c.seats}
              </span>
              <span role="cell">{c.plurality_province_name}</span>
              <span role="cell">
                  {raceByConstituency[c.id] ? (
                  <Link href={`/campaign/${raceByConstituency[c.id]}`}>Race</Link>
                ) : (
                  "-"
                )}
              </span>
            </div>
          ))}
        </div>
      </details>
    </GameShell>
  );
}
