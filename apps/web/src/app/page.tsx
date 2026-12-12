import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { ASSEMBLY_SEAT_TOTAL, MAJORITY_THRESHOLD } from "@lorsain/content/parties";
import { CANON_COUNTRY, PROVINCE_COUNT, CONSTITUENCY_COUNT } from "@lorsain/content/geography";
import { formatGameDate, daysBetween } from "@lorsain/sim-core";
import { getLiveAssemblySnapshot } from "@/lib/assembly";
import { getLiveGameDate, getLiveWorldRow, getRegistrationMode, readWorldMeta } from "@/lib/live-world";
import { getCurrentAccount } from "@/lib/auth-session";
import { PoliticalNewsFeed } from "@/components/news/PoliticalNewsFeed";
import { NEXT_ASSEMBLY_ELECTION, NEXT_PRESIDENTIAL_ELECTION } from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const account = await getCurrentAccount().catch(() => null);
  const gameDate = await getLiveGameDate();
  const snap = await getLiveAssemblySnapshot();
  const ws = await getLiveWorldRow();
  const meta = readWorldMeta(ws?.metadata);
  const regMode = await getRegistrationMode();
  const daysToAssembly = daysBetween(gameDate, NEXT_ASSEMBLY_ELECTION);
  const daysToPres = daysBetween(gameDate, NEXT_PRESIDENTIAL_ELECTION);
  const paused = meta.paused === true;

  return (
    <GameShell gameDateLabel={formatGameDate(gameDate)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Republic of Terena</p>
        <h1>Lorsain Online</h1>
        <p className="lo-page-sub">
          Persistent multiplayer politics in {CANON_COUNTRY.capital}. {ASSEMBLY_SEAT_TOTAL}-seat
          National Assembly.
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 20 }}>
        <p style={{ margin: "0 0 8px", color: "var(--color-text-muted)", fontSize: "0.9rem" }}>
          In-game date {formatGameDate(gameDate)}
          {paused ? " (world paused)" : ""}. Next Assembly election in {daysToAssembly} in-game
          days; presidential election in {daysToPres} in-game days.
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {account ? (
            <Link href="/agenda" className="lo-btn lo-btn-primary">
              Open agenda
            </Link>
          ) : (
            <>
              {regMode !== "closed" ? (
                <Link href="/register" className="lo-btn lo-btn-primary">
                  Create account
                </Link>
              ) : null}
              <Link href="/login" className="lo-btn lo-btn-ghost">
                Sign in
              </Link>
            </>
          )}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }} className="lo-home-grid">
        <div className="lo-card">
          <h2 style={{ fontSize: "1rem", marginBottom: 10 }}>Geography</h2>
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            {PROVINCE_COUNT} regions ({CANON_COUNTRY.provinces} provinces and the Federal District),{" "}
            {CONSTITUENCY_COUNT} Assembly constituencies, {ASSEMBLY_SEAT_TOTAL} seats (majority{" "}
            {MAJORITY_THRESHOLD}).
          </p>
        </div>
        <div className="lo-card">
          <h2 style={{ fontSize: "1rem", marginBottom: 10 }}>Assembly composition</h2>
          {snap.parties.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
              Seat data is not available yet.
            </p>
          ) : (
            snap.parties.map((p) => (
              <div key={p.canonId} className="lo-party-row">
                <span className="lo-party-dot" style={{ background: p.color }} />
                <span style={{ flex: 1, minWidth: 0 }}>{p.name}</span>
                <strong>{p.seats}</strong>
              </div>
            ))
          )}
        </div>
      </div>

      <div style={{ marginTop: 20 }}>
        <PoliticalNewsFeed limit={8} />
      </div>
    </GameShell>
  );
}
