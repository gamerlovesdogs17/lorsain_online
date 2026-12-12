import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { getLiveGameDateLabel } from "@/lib/live-world";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const gameDateLabel = await getLiveGameDateLabel().catch(() => null);

  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-auth-split">
        <aside className="lo-auth-visual" aria-hidden={false}>
          <div className="lo-auth-visual-inner">
            <p className="lo-eyebrow">Republic of Terena</p>
            <h2 className="lo-auth-visual-title">A political simulation in a living republic.</h2>
            <p className="lo-auth-visual-copy">
              Run for office, build a party, pass laws, and work the calendar alongside other players.
            </p>
          </div>
        </aside>
        <div className="lo-auth-panel">
          <p className="lo-auth-switch">
            New to the game? <Link href="/register">Create an account</Link>
          </p>
          <div className="lo-page-title" style={{ borderBottom: "none", marginBottom: 16, paddingBottom: 0 }}>
            <h1>Welcome back</h1>
            <p className="lo-page-sub">Sign in to continue your political career.</p>
          </div>
          <div className="lo-card" style={{ maxWidth: 420, width: "100%" }}>
            <LoginForm />
          </div>
        </div>
      </div>
    </GameShell>
  );
}
