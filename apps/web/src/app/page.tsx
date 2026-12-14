import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { ASSEMBLY_SEAT_TOTAL, MAJORITY_THRESHOLD } from "@lorsain/content/parties";
import { CANON_COUNTRY, PROVINCE_COUNT, CONSTITUENCY_COUNT } from "@lorsain/content/geography";
import { formatGameDate, daysBetween } from "@lorsain/sim-core";
import { getLiveAssemblySnapshot } from "@/lib/assembly";
import { getLiveGameDate, getRegistrationMode } from "@/lib/live-world";
import { getPublicWorldStatus } from "@/lib/world-status";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { PoliticalNewsFeed } from "@/components/news/PoliticalNewsFeed";
import { NEXT_ASSEMBLY_ELECTION, NEXT_PRESIDENTIAL_ELECTION } from "@lorsain/content/scenario";
import { getPresidentRecord, getSittingPresidentId } from "@/lib/executive";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const account = await getCurrentAccount().catch(() => null);
  const player = account ? await getShellPlayer(account.id, account.username) : null;
  const gameDate = await getLiveGameDate();
  const snap = await getLiveAssemblySnapshot();
  const worldStatus = await getPublicWorldStatus();
  const regMode = await getRegistrationMode();
  const daysToAssembly = daysBetween(gameDate, NEXT_ASSEMBLY_ELECTION);
  const daysToPres = daysBetween(gameDate, NEXT_PRESIDENTIAL_ELECTION);
  const presidentId = await getSittingPresidentId().catch(() => null);
  const president = await getPresidentRecord(presidentId).catch(() => null);
  const yearLabel = formatGameDate(gameDate);
  const maxSeats = Math.max(...snap.parties.map((p) => p.seats), 1);

  const returning = Boolean(player?.hasPolitician);

  return (
    <GameShell gameDateLabel={yearLabel} player={player}>
      <section className={returning ? "lo-hero-e lo-hero-e-compact" : "lo-hero-e"}>
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/imagery/terena-seal.svg"
            alt=""
            className="lo-hero-seal"
            width={returning ? 40 : 56}
            height={returning ? 40 : 56}
          />
          <p className="lo-eyebrow">Republic of Terena</p>
          <h1>{returning ? "Welcome back" : "Lorsain Online"}</h1>
          <p className="lo-hero-tagline">
            {returning
              ? `Political developments in ${CANON_COUNTRY.capital} — open your agenda or read the Chronicle.`
              : `Persistent multiplayer politics in ${CANON_COUNTRY.capital}. Contest seats, lead parties, and govern a living republic.`}
          </p>
          <div className="lo-hero-cta">
            {account ? (
              <Link href={player?.hasPolitician ? "/agenda" : "/create"} className="lo-btn lo-btn-primary">
                {player?.hasPolitician ? "Open agenda" : "Create your politician"}
              </Link>
            ) : (
              <>
                {regMode !== "closed" ? (
                  <Link href="/register" className="lo-btn lo-btn-primary">
                    Register
                  </Link>
                ) : null}
                <Link href="/login" className="lo-btn lo-btn-ghost">
                  Sign in
                </Link>
                <Link href="/help" className="lo-btn lo-btn-ghost">
                  How it works
                </Link>
              </>
            )}
            <Link href="/news" className="lo-btn lo-btn-ghost">
              Chronicle
            </Link>
            <Link href="/elections" className="lo-btn lo-btn-ghost">
              Elections
            </Link>
          </div>
          <p className="lo-hero-meta">
            {yearLabel} · {worldStatus.label} · Assembly election in {daysToAssembly} days ·
            presidential in {daysToPres} days
          </p>
        </div>
        {!returning ? (
          <p className="lo-photo-credit">
            Atmospheric photography — not a Terena location.{" "}
            <Link href="/credits/imagery">Photo credits</Link>
          </p>
        ) : null}
      </section>

      <section className="lo-paper-masthead" aria-label="Terena political journal">
        <p className="lo-eyebrow">The Terena Chronicle</p>
        <h2>Political developments</h2>
        <p className="lo-paper-masthead-lead">
          Authoritative reporting from the living republic — elections, government, parties, and
          the Assembly.
        </p>
        <p className="lo-meta" style={{ marginTop: 10 }}>
          <Link href="/news">Full chronicle →</Link>
        </p>
      </section>

      <div className="lo-home-board">
        <section className="lo-card">
          <p className="lo-label">Presidency</p>
          <h2 style={{ fontFamily: "var(--font-serif)", fontSize: "1.35rem", margin: "6px 0 8px" }}>
            {president ? (
              <Link href={`/politicians/${president.slug}`}>{president.fullName}</Link>
            ) : (
              "Vacant"
            )}
          </h2>
          <p className="lo-meta" style={{ margin: "0 0 12px" }}>
            Sitting head of the executive · {CANON_COUNTRY.capital}
          </p>
          <Link href="/executive" className="lo-btn lo-btn-ghost lo-btn-compact">
            Office of the President
          </Link>
        </section>

        <section className="lo-card">
          <p className="lo-label">National Assembly</p>
          <p className="lo-stat-value" style={{ margin: "4px 0 2px" }}>
            {ASSEMBLY_SEAT_TOTAL}
          </p>
          <p className="lo-meta" style={{ margin: "0 0 10px" }}>
            seats · majority {MAJORITY_THRESHOLD} · {CONSTITUENCY_COUNT} constituencies ·{" "}
            {PROVINCE_COUNT} regions
          </p>
          <div className="lo-assembly-bars" aria-label="Party seat composition">
            {snap.parties.slice(0, 7).map((p) => (
              <div key={p.short ?? p.name} className="lo-assembly-bar">
                <span style={{ fontWeight: 600 }}>{p.short ?? p.name}</span>
                <div className="lo-assembly-bar-track" aria-hidden>
                  <div
                    className="lo-assembly-bar-fill"
                    style={{
                      width: `${Math.max(4, (p.seats / maxSeats) * 100)}%`,
                      background: p.color ?? "var(--color-accent)",
                    }}
                  />
                </div>
                <span className="lo-num">{p.seats}</span>
              </div>
            ))}
          </div>
          <p style={{ margin: "12px 0 0" }}>
            <Link href="/assembly">Open chamber</Link>
            {" · "}
            <Link href="/elections">Electoral calendar</Link>
          </p>
        </section>
      </div>

      <PoliticalNewsFeed limit={6} />
    </GameShell>
  );
}
