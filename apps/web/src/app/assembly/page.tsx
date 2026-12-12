import { GameShell } from "@/components/shell/GameShell";
import { Hemicycle } from "@/components/assembly/Hemicycle";
import { CANON_PARTIES, ASSEMBLY_SEAT_TOTAL, MAJORITY_THRESHOLD } from "@lorsain/content/parties";
import { formatGameDate } from "@lorsain/sim-core";
import { CANON_SCENARIO, SCENARIO_START_DATE } from "@lorsain/content/scenario";

export default function AssemblyPage() {
  const parties = CANON_PARTIES.map((p) => ({
    id: p.short,
    color: p.color,
    seats: p.assembly_seats,
  }));

  const govBloc = CANON_PARTIES.filter((p) => ["LAB", "GRN", "PM"].includes(p.short));
  const govSeats = govBloc.reduce((s, p) => s + p.assembly_seats, 0);
  const shortfall = MAJORITY_THRESHOLD - govSeats;

  return (
    <GameShell gameDateLabel={formatGameDate(SCENARIO_START_DATE)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">National Assembly of Terena</p>
        <h1>The Chamber</h1>
        <p className="lo-page-sub">
          {ASSEMBLY_SEAT_TOTAL} seats · Majority {MAJORITY_THRESHOLD} · Scenario {CANON_SCENARIO.id} ·
          Term ends {formatGameDate(CANON_SCENARIO.assembly.term_end)}
        </p>
      </div>

      <div className="lo-stage">
        <div className="lo-stage-header">
          <span>National Assembly · Republic of Terena</span>
          <span>{formatGameDate(SCENARIO_START_DATE)}</span>
        </div>
        <Hemicycle parties={parties} />
        <p className="lo-stage-note">
          Government bloc (LAB + GRN + PM): <strong>{govSeats}</strong> ·
          {shortfall > 0
            ? <> {shortfall} short of majority</>
            : <> at or above majority</>}
        </p>
        <div className="lo-stage-legend">
          {CANON_PARTIES.map((p) => (
            <span key={p.id} className="lo-legend-item">
              <span className="lo-party-dot" style={{ background: p.color }} />
              {p.short} <strong>{p.assembly_seats}</strong>
            </span>
          ))}
        </div>
      </div>

      <div className="lo-card" style={{ marginTop: 16 }}>
        <h2 style={{ fontSize: "0.85rem", marginBottom: 8 }}>Seat composition</h2>
        <div className="lo-seat-bar" aria-hidden>
          {CANON_PARTIES.map((p) => (
            <div
              key={p.id}
              title={`${p.name}: ${p.assembly_seats}`}
              style={{ flex: `0 0 ${(p.assembly_seats / ASSEMBLY_SEAT_TOTAL) * 100}%`, background: p.color }}
            />
          ))}
        </div>
        <p style={{ margin: "10px 0 0", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
          Read-only composition from canon seed. Live vote queues and bill lifecycle arrive in a later Phase 1 slice.
        </p>
      </div>
    </GameShell>
  );
}
