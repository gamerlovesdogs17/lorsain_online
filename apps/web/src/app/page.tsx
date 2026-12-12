import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { CANON_PARTIES, ASSEMBLY_SEAT_TOTAL, MAJORITY_THRESHOLD } from "@lorsain/content/parties";
import { CANON_COUNTRY, PROVINCE_COUNT, CONSTITUENCY_COUNT } from "@lorsain/content/geography";
import {
  CANON_SCENARIO,
  NEXT_ASSEMBLY_ELECTION,
  NEXT_PRESIDENTIAL_ELECTION,
  SCENARIO_START_DATE,
} from "@lorsain/content/scenario";
import { formatGameDate, daysBetween } from "@lorsain/sim-core";

/** Landing page — canon facts only; dates from scenario JSON. */
export default function HomePage() {
  const daysToAssembly = daysBetween(SCENARIO_START_DATE, NEXT_ASSEMBLY_ELECTION);
  const daysToPres = daysBetween(SCENARIO_START_DATE, NEXT_PRESIDENTIAL_ELECTION);

  return (
    <GameShell gameDateLabel={formatGameDate(SCENARIO_START_DATE)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Republic of Terena</p>
        <h1>Lorsain Online</h1>
        <p className="lo-page-sub">
          Persistent multiplayer political simulation · {CANON_COUNTRY.capital} · {ASSEMBLY_SEAT_TOTAL}-seat National Assembly
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 20 }}>
        <p style={{ margin: "0 0 12px", color: "var(--color-text-muted)", fontSize: "0.9rem" }}>
          Scenario {CANON_SCENARIO.id} opens {formatGameDate(SCENARIO_START_DATE)}.
          Next Assembly election in {daysToAssembly} days; presidential election in {daysToPres} days.
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link href="/register" className="lo-btn lo-btn-primary">Create account</Link>
          <Link href="/login" className="lo-btn lo-btn-ghost">Sign in</Link>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }} className="lo-home-grid">
        <div className="lo-card">
          <h2 style={{ fontSize: "1rem", marginBottom: 10 }}>Canon geography</h2>
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            {PROVINCE_COUNT} geographic units ({CANON_COUNTRY.provinces} provinces + Federal District) ·
            {" "}{CONSTITUENCY_COUNT} STV constituencies · {ASSEMBLY_SEAT_TOTAL} seats · majority {MAJORITY_THRESHOLD}
          </p>
        </div>
        <div className="lo-card">
          <h2 style={{ fontSize: "1rem", marginBottom: 10 }}>Assembly composition</h2>
          {CANON_PARTIES.map((p) => (
            <div key={p.id} className="lo-party-row">
              <span className="lo-party-dot" style={{ background: p.color }} />
              <span style={{ flex: 1, minWidth: 0 }}>{p.name}</span>
              <strong>{p.assembly_seats}</strong>
            </div>
          ))}
        </div>
      </div>
    </GameShell>
  );
}
