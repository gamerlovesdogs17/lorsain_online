import { GameShell } from "@/components/shell/GameShell";
import { Hemicycle } from "@/components/assembly/Hemicycle";
import { formatGameDate } from "@lorsain/sim-core";
import { getLiveAssemblySnapshot } from "@/lib/assembly";
import { listBills } from "@/lib/legislature";
import { getDb } from "@/lib/db";
import { legislativeVotes } from "@lorsain/db/schema";
import { eq, sql } from "@lorsain/db/drizzle";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AssemblyPage() {
  const live = await getLiveAssemblySnapshot();
  const recentBills = await listBills(6);
  const db = getDb();
  const openVotes = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(legislativeVotes)
    .where(eq(legislativeVotes.status, "open"));

  const parties = live.parties.map((p) => ({
    id: p.short,
    color: p.color,
    seats: p.seats,
  }));

  const largest = live.parties[0];

  return (
    <GameShell gameDateLabel={formatGameDate(live.gameDate)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">National Assembly of Terena</p>
        <h1>The Chamber</h1>
        <p className="lo-page-sub">
          {live.occupiedSeats}/{live.totalSeats} seated · Majority {live.majorityThreshold}
          {live.vacantSeats > 0 ? ` · ${live.vacantSeats} vacant` : ""} · Live membership
        </p>
      </div>

      <div className="lo-agenda-grid">
        <div className="lo-stage">
          <div className="lo-stage-header">
            <span>National Assembly · Republic of Terena</span>
            <span>{formatGameDate(live.gameDate)}</span>
          </div>
          {parties.length > 0 ? (
            <div className="lo-hemicycle-container">
              <Hemicycle parties={parties} />
            </div>
          ) : (
            <p className="lo-stage-note">Assembly seats are not seeded yet.</p>
          )}
          <div className="lo-stage-floor-arc" aria-hidden="true" />
          <p className="lo-speaker-label">
            Speaker&apos;s Dais
            {live.speaker ? ` — ${live.speaker.fullName}` : " — vacant"}
          </p>
          <div className="lo-stage-legend">
            {live.parties.map((p) => (
              <span key={p.canonId} className="lo-legend-item">
                <span className="lo-party-dot" style={{ background: p.color }} />
                {p.short} <strong>{p.seats}</strong>
              </span>
            ))}
          </div>
        </div>

        <aside>
          <section className="lo-agenda-panel">
            <h2 className="lo-agenda-heading">Leadership</h2>
            <p className="lo-agenda-panel-lead">
              Speaker:{" "}
              {live.speaker ? (
                <Link href={`/politicians/${live.speaker.slug}`}>{live.speaker.fullName}</Link>
              ) : (
                <em>vacant</em>
              )}
            </p>
            <p className="lo-agenda-meta">
              President:{" "}
              {live.president ? (
                <Link href={`/politicians/${live.president.slug}`}>{live.president.fullName}</Link>
              ) : (
                <em>vacant</em>
              )}
            </p>
            {largest ? (
              <p className="lo-agenda-meta">
                Largest: {largest.short} ({largest.seats})
                {largest.seats >= live.majorityThreshold ? " · majority" : ""}
              </p>
            ) : null}
          </section>

          <section className="lo-agenda-panel">
            <h2 className="lo-agenda-heading">Legislative business</h2>
            <p className="lo-agenda-meta">Open votes: {openVotes[0]?.n ?? 0}</p>
            <div className="lo-agenda-actions">
              <Link href="/assembly/bills" className="lo-btn lo-btn-primary">
                Bills &amp; votes
              </Link>
            </div>
            <ul className="lo-agenda-list" style={{ marginTop: 12 }}>
              {recentBills.slice(0, 5).map((b) => (
                <li key={b.id} className="lo-agenda-item">
                  <span className="lo-agenda-kind">{b.status}</span>
                  <Link href={`/assembly/bills/${b.id}`} className="lo-agenda-title">
                    {b.shortCode}
                  </Link>
                  <span className="lo-agenda-detail">{b.title}</span>
                </li>
              ))}
              {recentBills.length === 0 ? (
                <li className="lo-agenda-empty">No bills on the order paper.</li>
              ) : null}
            </ul>
          </section>
        </aside>
      </div>
    </GameShell>
  );
}
