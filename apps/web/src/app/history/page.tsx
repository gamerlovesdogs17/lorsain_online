import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { getLiveGameDateLabel } from "@/lib/live-world";
import {
  HISTORICAL_CANDIDATES_2026,
  PRESIDENTIAL_ADMINISTRATIONS,
  TERENA_HISTORY_TIMELINE,
  WORLD_HISTORY_TIMELINE,
  WORLD_INSTITUTIONS,
} from "@lorsain/content/history";
import { getPartyById } from "@lorsain/content/parties";
import { WORLD_COUNTRIES, WORLD_LEADERS } from "@lorsain/content/world-reference";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";

export const dynamic = "force-dynamic";

export default async function HistoryPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string }>;
}) {
  const sp = (await searchParams) ?? {};
  const q = (sp.q ?? "").trim().toLowerCase();
  const gameDateLabel = await getLiveGameDateLabel();
  const nowAdmin = PRESIDENTIAL_ADMINISTRATIONS.find((a) => a.termEnd === null || a.id.includes("VELIC_2"));
  const candidates = HISTORICAL_CANDIDATES_2026.filter((c) => {
    if (c.status === "sitting") return false;
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.constituencyId ? constituencyDisplayName(c.constituencyId).toLowerCase().includes(q) : false)
    );
  }).slice(0, 40);

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Political history</p>
          <h1>Record of Terena</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            Administrations, national timeline, and historical contests.
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <span className="lo-pill">{PRESIDENTIAL_ADMINISTRATIONS.length} administrations</span>
        </div>
      </div>

      <div className="lo-history-layout">
        <nav className="lo-history-toc" aria-label="History sections">
          <a href="#administrations">Administrations</a>
          <a href="#timeline">National timeline</a>
          <a href="#candidates">Historical candidates</a>
          <a href="#institutions">Institutions</a>
          <a href="#world">International</a>
        </nav>

        <div>
          <section id="administrations" className="lo-card" style={{ marginBottom: 16 }}>
            <h2>Presidential administrations</h2>
            <div className="lo-issue-grid" style={{ marginTop: 12 }}>
              {PRESIDENTIAL_ADMINISTRATIONS.map((a) => {
                const party = a.partyId ? getPartyById(a.partyId) : null;
                const current = a.id === nowAdmin?.id || a.termEnd === "2029-01-20";
                return (
                  <article key={a.id} className="lo-issue-card" style={current ? { borderColor: "var(--color-accent)" } : undefined}>
                    <p className="lo-label">{current ? "Recent" : "Historical"}</p>
                    <h3 style={{ fontFamily: "var(--font-serif)", fontSize: "1.15rem" }}>{a.presidentName}</h3>
                    <p className="lo-meta" style={{ margin: "4px 0 0" }}>
                      {a.termStart}
                      {a.termEnd ? ` to ${a.termEnd}` : " to present (record)"}
                      {party ? ` · ${party.short}` : ""}
                    </p>
                  </article>
                );
              })}
            </div>
          </section>

          <section id="timeline" className="lo-card" style={{ marginBottom: 16 }}>
            <h2>National timeline</h2>
            <ul className="lo-timeline" style={{ marginTop: 14 }}>
              {TERENA_HISTORY_TIMELINE.map((e, i) => (
                <li key={`${e.year}-${i}`}>
                  <div className="lo-timeline-date">{e.year}</div>
                  <strong>{e.title}</strong>
                  {e.summary ? <p className="lo-meta" style={{ margin: "4px 0 0" }}>{e.summary}</p> : null}
                </li>
              ))}
            </ul>
          </section>

          <section id="candidates" className="lo-card" style={{ marginBottom: 16 }}>
            <h2>Historical candidates</h2>
            <form method="get" style={{ display: "flex", gap: 8, margin: "12px 0" }}>
              <input
                className="lo-input"
                name="q"
                defaultValue={sp.q ?? ""}
                placeholder="Search name or constituency…"
                aria-label="Search historical candidates"
                style={{ flex: 1 }}
              />
              <button type="submit" className="lo-btn lo-btn-ghost lo-btn-compact">
                Search
              </button>
            </form>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {candidates.map((c) => {
                const party = c.partyId ? getPartyById(c.partyId) : null;
                return (
                  <li key={c.id} style={{ marginBottom: 8 }}>
                    <strong>{c.name}</strong>
                    <span className="lo-meta">
                      {" "}
                      · {party?.short ?? "Independent"}
                      {c.constituencyId ? ` · ${constituencyDisplayName(c.constituencyId)}` : ""}
                      {c.background ? ` · ${c.background}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          <section id="institutions" className="lo-card" style={{ marginBottom: 16 }}>
            <h2>Domestic institutions</h2>
            <ul style={{ margin: "12px 0 0", paddingLeft: 18 }}>
              {WORLD_INSTITUTIONS.filter((i) => (i.type ?? "").toLowerCase().includes("terena") || (i.name ?? "").includes("Terena"))
                .concat(WORLD_INSTITUTIONS.slice(0, 8))
                .filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i)
                .slice(0, 12)
                .map((inst) => (
                  <li key={inst.id} style={{ marginBottom: 6 }}>
                    <strong>{inst.name}</strong>
                    <span className="lo-meta">
                      {" "}
                      · {inst.type}
                      {inst.founded ? ` · founded ${inst.founded}` : ""}
                    </span>
                  </li>
                ))}
            </ul>
          </section>

          <section id="world" className="lo-card">
            <h2>International reference</h2>
            <p className="lo-meta">Selected world timeline events and peer governments.</p>
            <ul className="lo-timeline" style={{ marginTop: 12 }}>
              {WORLD_HISTORY_TIMELINE.slice(0, 16).map((e, i) => (
                <li key={`w-${e.year}-${i}`}>
                  <div className="lo-timeline-date">{e.year}</div>
                  <strong>{e.title}</strong>
                  {e.summary ? <p className="lo-meta" style={{ margin: "4px 0 0" }}>{e.summary}</p> : null}
                </li>
              ))}
            </ul>
            <h3 style={{ marginTop: 18 }}>Peer states</h3>
            <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
              {WORLD_COUNTRIES.slice(0, 12).map((c) => {
                const leader = WORLD_LEADERS.find((l) => l.countryId === c.id);
                return (
                  <li key={c.id}>
                    {c.name}
                    {leader ? ` · ${leader.name}` : ""}
                  </li>
                );
              })}
            </ul>
            <p style={{ marginTop: 12 }}>
              <Link href="/constitution">Constitution</Link>
              {" · "}
              <Link href="/laws">Statute book</Link>
            </p>
          </section>
        </div>
      </div>
    </GameShell>
  );
}
