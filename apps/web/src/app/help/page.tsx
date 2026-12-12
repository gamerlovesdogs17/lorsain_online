import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { TerenaGuide } from "@/components/onboarding/TerenaGuide";
import { TutorialReplayButton } from "@/components/onboarding/BeginnerTutorial";
import { getCurrentAccount } from "@/lib/auth-session";
import { getShellPlayer } from "@/lib/owned-politician";
import { getLiveGameDateLabel } from "@/lib/live-world";

export const dynamic = "force-dynamic";

export default async function HelpPage() {
  const account = await getCurrentAccount().catch(() => null);
  const player = account ? await getShellPlayer(account.id, account.username) : null;
  const gameDateLabel = await getLiveGameDateLabel().catch(() => null);

  return (
    <GameShell gameDateLabel={gameDateLabel} player={player}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Help</p>
        <h1>Player handbook</h1>
        <p className="lo-page-sub">Practical answers for getting started in the Republic of Terena.</p>
      </div>

      <div className="lo-help-grid">
        <section className="lo-card">
          <h2 style={{ fontSize: "1.05rem", marginBottom: 10 }}>First steps</h2>
          <ol className="lo-help-list">
            <li>
              <Link href="/register">Create an account</Link>, then{" "}
              <Link href="/create">create a politician</Link>.
            </li>
            <li>Choose a home constituency on the map  -  that is where your early races begin.</li>
            <li>
              Join a <Link href="/parties">party</Link> or stay independent, then watch your{" "}
              <Link href="/agenda">agenda</Link> for deadlines.
            </li>
            <li>
              Follow the <Link href="/elections">electoral calendar</Link> and the{" "}
              <Link href="/assembly">National Assembly</Link>.
            </li>
          </ol>
        </section>

        <section className="lo-card">
          <h2 style={{ fontSize: "1.05rem", marginBottom: 10 }}>Where to look</h2>
          <ul className="lo-help-list">
            <li>
              <strong>Agenda</strong>  -  your personal HQ and pending decisions.
            </li>
            <li>
              <strong>Messages</strong>  -  private and group political correspondence.
            </li>
            <li>
              <strong>Elections</strong>  -  national cycles, constituency races, and polling.
            </li>
            <li>
              <strong>Government</strong>  -  Assembly, bills, executive, laws, constitution.
            </li>
          </ul>
        </section>
      </div>

      <div className="lo-card" style={{ marginTop: 20 }}>
        <h2 style={{ fontSize: "1.05rem", marginBottom: 10 }}>Beginner tutorial</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.9rem", color: "var(--color-text-muted)" }}>
          A short, dismissible walkthrough of Agenda, geography, elections, and the chamber. Replay
          anytime.
        </p>
        <TutorialReplayButton />
      </div>

      <div style={{ marginTop: 20 }}>
        <TerenaGuide variant={player?.hasPolitician ? "agenda" : "unelected"} />
      </div>

      <p style={{ marginTop: 24, fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
        Site photography credits and imagery policy:{" "}
        <Link href="/credits/imagery">Imagery attribution</Link>.
      </p>
    </GameShell>
  );
}
