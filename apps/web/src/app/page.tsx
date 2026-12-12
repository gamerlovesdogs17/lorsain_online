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
import { BeginnerTutorial } from "@/components/onboarding/BeginnerTutorial";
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

  return (
    <GameShell gameDateLabel={yearLabel} player={player}>
      <section className="lo-hero">
        <div className="lo-hero-inner">
          <p className="lo-eyebrow">Republic of Terena</p>
          <h1 className="lo-hero-brand">Lorsain Online</h1>
          <p className="lo-hero-year">{yearLabel}</p>
          <p className="lo-hero-tagline">
            Persistent multiplayer politics. Run for office, build a party, and shape the republic
            alongside other players.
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
              </>
            )}
            <Link href="/elections" className="lo-btn lo-btn-ghost">
              Electoral map
            </Link>
          </div>
          <p className="lo-hero-meta">
            World {worldStatus.label.toLowerCase()}. Next Assembly election in {daysToAssembly}{" "}
            in-game days; presidential election in {daysToPres} in-game days.
          </p>
        </div>
      </section>

      <section className="lo-home-rise">
        <h2>Your rise starts in {CANON_COUNTRY.capital}</h2>
        <p>
          Every Assembly seat, party chair, and cabinet post is contested by players and NPCs in a
          living political calendar. Pick a home constituency, pick a side, and climb.
        </p>
        <div className="lo-home-rise-actions">
          <Link href={account ? "/create" : "/register"} className="lo-btn lo-btn-primary">
            Create your character
          </Link>
          <Link href="/parties" className="lo-btn lo-btn-ghost">
            Explore parties
          </Link>
        </div>
      </section>

      <div className="lo-home-grid">
        <div className="lo-card">
          <h2 style={{ fontSize: "1rem", marginBottom: 10 }}>Presidency</h2>
          {president ? (
            <p style={{ margin: 0, fontSize: "0.9rem" }}>
              <Link href={`/politicians/${president.slug}`}>{president.fullName}</Link>
              {president.isNpc ? " (NPC)" : ""} · Office of the President
            </p>
          ) : (
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
              No sitting president recorded.
            </p>
          )}
          <p style={{ margin: "10px 0 0", fontSize: "0.8rem" }}>
            <Link href="/executive">Executive office</Link>
          </p>
        </div>
        <div className="lo-card">
          <h2 style={{ fontSize: "1rem", marginBottom: 10 }}>National Assembly</h2>
          <p style={{ margin: "0 0 10px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            {ASSEMBLY_SEAT_TOTAL} seats · majority {MAJORITY_THRESHOLD} · {CONSTITUENCY_COUNT}{" "}
            constituencies across {PROVINCE_COUNT} regions
          </p>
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
          <p style={{ margin: "10px 0 0", fontSize: "0.8rem" }}>
            <Link href="/assembly">Open chamber</Link>
          </p>
        </div>
      </div>

      <div style={{ marginTop: 20 }}>
        <PoliticalNewsFeed limit={8} />
      </div>
      <BeginnerTutorial auto />
    </GameShell>
  );
}
