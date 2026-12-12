import { GameShell } from "@/components/shell/GameShell";
import { Hemicycle } from "@/components/assembly/Hemicycle";
import { formatGameDate } from "@lorsain/sim-core";
import { getLiveAssemblySnapshot } from "@/lib/assembly";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AssemblyPage() {
  const live = await getLiveAssemblySnapshot();
  const parties = live.parties.map((p) => ({
    id: p.short,
    color: p.color,
    seats: p.seats,
  }));

  const largest = live.parties[0];
  const opposition = live.parties.slice(1);
  const oppositionSeats = opposition.reduce((s, p) => s + p.seats, 0);

  return (
    <GameShell gameDateLabel={formatGameDate(live.gameDate)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">National Assembly of Terena</p>
        <h1>The Chamber</h1>
        <p className="lo-page-sub">
          {live.occupiedSeats}/{live.totalSeats} seated · Majority {live.majorityThreshold}
          {live.vacantSeats > 0 ? ` · ${live.vacantSeats} vacant` : ""} · Live institutional membership
        </p>
      </div>

      <div className="lo-stage">
        <div className="lo-stage-header">
          <span>National Assembly · Republic of Terena</span>
          <span>{formatGameDate(live.gameDate)}</span>
        </div>
        {parties.length > 0 ? (
          <Hemicycle parties={parties} />
        ) : (
          <p className="lo-stage-note">
            Assembly seats are not seeded yet. Run the canonical seed to load the 420-member chamber.
          </p>
        )}
        <div className="lo-stage-legend">
          {live.parties.map((p) => (
            <span key={p.canonId} className="lo-legend-item">
              <span className="lo-party-dot" style={{ background: p.color }} />
              {p.short} <strong>{p.seats}</strong>
            </span>
          ))}
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 16,
          marginTop: 16,
        }}
      >
        <section className="lo-card">
          <h2 style={{ fontSize: "0.85rem", marginBottom: 8 }}>Leadership</h2>
          <p style={{ margin: 0, fontSize: "0.9rem" }}>
            Speaker:{" "}
            {live.speaker ? (
              <Link href={`/politicians/${live.speaker.slug}`}>{live.speaker.fullName}</Link>
            ) : (
              <em>vacant</em>
            )}
          </p>
          <p style={{ margin: "6px 0 0", fontSize: "0.9rem" }}>
            President:{" "}
            {live.president ? (
              <Link href={`/politicians/${live.president.slug}`}>{live.president.fullName}</Link>
            ) : (
              <em>vacant</em>
            )}
          </p>
        </section>

        <section className="lo-card">
          <h2 style={{ fontSize: "0.85rem", marginBottom: 8 }}>Balance</h2>
          {largest ? (
            <p style={{ margin: 0, fontSize: "0.9rem" }}>
              Largest party: <strong>{largest.short}</strong> ({largest.seats}) · Others{" "}
              {oppositionSeats}
              {largest.seats >= live.majorityThreshold
                ? " · holds majority"
                : ` · ${live.majorityThreshold - largest.seats} short of majority alone`}
            </p>
          ) : (
            <p style={{ margin: 0, fontSize: "0.9rem" }}>No seated parties.</p>
          )}
          <p style={{ margin: "8px 0 0", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
            Composition is read from live assembly_seats. Party seat totals update after elections,
            resignations, and vacancies — not from static scenario constants.
          </p>
        </section>

        <section className="lo-card">
          <h2 style={{ fontSize: "0.85rem", marginBottom: 8 }}>Legislative business</h2>
          <p style={{ margin: 0, fontSize: "0.9rem" }}>
            <Link href="/assembly/bills">Bills &amp; votes</Link>
          </p>
          <p style={{ margin: "6px 0 0", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
            Eligible members may introduce legislation. Presidential signature completes the ordinary
            bill lifecycle (Phase 2C).
          </p>
        </section>
      </div>
    </GameShell>
  );
}
