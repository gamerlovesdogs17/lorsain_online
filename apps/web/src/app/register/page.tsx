import Link from "next/link";
import { Suspense } from "react";
import { GameShell } from "@/components/shell/GameShell";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { getRegistrationMode, getLiveGameDateLabel } from "@/lib/live-world";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const mode = await getRegistrationMode();
  const gameDateLabel = await getLiveGameDateLabel();

  if (mode === "closed") {
    return (
      <GameShell gameDateLabel={gameDateLabel}>
        <div className="lo-auth-split">
          <aside className="lo-auth-visual">
            <div className="lo-auth-visual-inner">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/imagery/terena-seal.svg"
                alt=""
                className="lo-auth-visual-seal"
                width={72}
                height={72}
              />
              <p className="lo-eyebrow">Republic of Terena</p>
              <h2 className="lo-auth-visual-title">Registration is closed for now.</h2>
              <p className="lo-auth-visual-copy">Existing players can still sign in and continue.</p>
              <p className="lo-photo-credit" style={{ position: "static", marginTop: 24, textAlign: "left" }}>
                Atmospheric photography — not a Terena location.{" "}
                <Link href="/credits/imagery">Photo credits</Link>
              </p>
            </div>
          </aside>
          <div className="lo-auth-panel">
            <div className="lo-page-title" style={{ borderBottom: "none" }}>
              <h1>Registration closed</h1>
              <p className="lo-page-sub">
                New accounts are not being accepted right now.{" "}
                <Link href="/login">Sign in</Link>
              </p>
            </div>
          </div>
        </div>
      </GameShell>
    );
  }

  const inviteOnly = mode === "invite";
  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-auth-split">
        <aside className="lo-auth-visual">
          <div className="lo-auth-visual-inner">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/imagery/terena-seal.svg"
              alt=""
              className="lo-auth-visual-seal"
              width={72}
              height={72}
            />
            <p className="lo-eyebrow">Republic of Terena</p>
            <h2 className="lo-auth-visual-title">Enter public life.</h2>
            <p className="lo-auth-visual-copy">
              Create an account, then craft a politician and choose where your career begins.
            </p>
            <p className="lo-photo-credit" style={{ position: "static", marginTop: 24, textAlign: "left" }}>
              Atmospheric photography — not a Terena location.{" "}
              <Link href="/credits/imagery">Photo credits</Link>
            </p>
          </div>
        </aside>
        <div className="lo-auth-panel">
          <p className="lo-auth-switch">
            Already playing? <Link href="/login">Sign in</Link>
          </p>
          <div className="lo-page-title" style={{ borderBottom: "none", marginBottom: 16, paddingBottom: 0 }}>
            <h1>{inviteOnly ? "Join by invitation" : "Create an account"}</h1>
            <p className="lo-page-sub">
              {inviteOnly
                ? "Registration requires an invitation from the host."
                : "Choose a username, email, and password."}
            </p>
          </div>
          <div className="lo-card" style={{ maxWidth: 420, width: "100%" }}>
            <Suspense fallback={<p>Loading…</p>}>
              <RegisterForm inviteOnly={inviteOnly} />
            </Suspense>
          </div>
        </div>
      </div>
    </GameShell>
  );
}
