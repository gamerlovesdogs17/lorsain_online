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

export default async function HistoryPage() {
  const gameDateLabel = await getLiveGameDateLabel();
  const nowAdmin = PRESIDENTIAL_ADMINISTRATIONS.find((a) => a.termEnd === null || a.id.includes("VELIC_2"));
  const sampleHistorical = HISTORICAL_CANDIDATES_2026.filter((c) => c.status !== "sitting").slice(0, 24);

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Political history</p>
          <h1>Record of Terena</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            Canonical administrations, elections and institutions. Historical figures are distinct
            from current officeholders.
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <span className="lo-pill">{PRESIDENTIAL_ADMINISTRATIONS.length} administrations</span>
          <span className="lo-pill">{TERENA_HISTORY_TIMELINE.length} national events</span>
        </div>
      </div>

      <nav className="lo-bill-nav" aria-label="History sections">
        <a href="#administrations" className="lo-bill-nav-link">Administrations</a>
        <a href="#terena-timeline" className="lo-bill-nav-link">National timeline</a>
        <a href="#assembly-2026" className="lo-bill-nav-link">Assembly 2026</a>
        <a href="#institutions" className="lo-bill-nav-link">Institutions</a>
        <a href="#world" className="lo-bill-nav-link">International</a>
      </nav>

      <section id="administrations" className="lo-card">
        <h2>Presidential administrations</h2>
        <p className="lo-muted">
          Officeholders below are historical or scenario record. Current play uses the live executive
          roster.
        </p>
        <ul className="lo-stack">
          {PRESIDENTIAL_ADMINISTRATIONS.map((a) => {
            const party = a.partyId ? getPartyById(a.partyId) : null;
            const current = a.id === nowAdmin?.id || a.termEnd === "2029-01-20";
            return (
              <li key={a.id}>
                <strong>{a.presidentName}</strong>
                {current ? " · scenario incumbent at start" : " · historical"}
                {" · "}
                {party?.name ?? "Independent"}
                {" · "}
                {a.termStart}
                {a.termEnd ? ` to ${a.termEnd}` : ""}
                {a.elected ? ` · elected ${a.elected}` : ""}
              </li>
            );
          })}
        </ul>
      </section>

      <section id="terena-timeline" className="lo-card">
        <h2>National timeline</h2>
        <ul className="lo-stack">
          {TERENA_HISTORY_TIMELINE.map((e) => (
            <li key={`${e.year}-${e.title}`}>
              <strong>{e.year}</strong>
              {": "}
              {e.title}
              {e.importance ? ` (${e.importance})` : ""}
            </li>
          ))}
        </ul>
      </section>

      <section id="assembly-2026" className="lo-card">
        <h2>Historical Assembly candidates (2026)</h2>
        <p className="lo-muted">
          Reference list from the 2026 national election record ({HISTORICAL_CANDIDATES_2026.length}{" "}
          names). These records are not live player or NPC accounts.
        </p>
        <ul className="lo-stack">
          {sampleHistorical.map((c) => {
            const party = c.partyId ? getPartyById(c.partyId) : null;
            return (
              <li key={c.id}>
                {c.name}
                {" · "}
                {party?.short ?? "Ind"}
                {c.constituencyId ? ` · ${constituencyDisplayName(c.constituencyId)}` : ""}
              </li>
            );
          })}
        </ul>
        <p className="lo-muted">Showing 24 of {HISTORICAL_CANDIDATES_2026.length} recorded candidates.</p>
      </section>

      <section id="institutions" className="lo-card">
        <h2>Established institutions</h2>
        <ul className="lo-stack">
          {WORLD_INSTITUTIONS.map((i) => (
            <li key={i.id}>
              <strong>{i.name}</strong> · {i.type}
              {i.founded != null ? ` · founded ${i.founded}` : ""}
            </li>
          ))}
        </ul>
        <p className="lo-muted">
          International bodies appear here as reference. Diplomatic gameplay is not active.
        </p>
      </section>

      <section id="world" className="lo-card">
        <h2>World timeline and neighbours</h2>
        <ul className="lo-stack">
          {WORLD_HISTORY_TIMELINE.slice(0, 16).map((e) => (
            <li key={`w-${e.year}-${e.title}`}>
              <strong>{e.year}</strong>
              {": "}
              {e.title}
            </li>
          ))}
        </ul>
        <h3>Selected countries</h3>
        <ul className="lo-stack">
          {WORLD_COUNTRIES.slice(0, 12).map((c) => {
            const leader = WORLD_LEADERS.find((l) => l.countryId === c.id);
            return (
              <li key={c.id}>
                {c.name}
                {c.region ? ` · ${c.region}` : ""}
                {leader ? ` · ${leader.title} ${leader.name}` : ""}
              </li>
            );
          })}
        </ul>
        <p className="lo-muted">
          {WORLD_COUNTRIES.length} countries on record.{" "}
          <Link href="/executive">Executive</Link> handles Terena offices only.
        </p>
      </section>
    </GameShell>
  );
}
