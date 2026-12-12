import { Suspense } from "react";
import { GameShell } from "@/components/shell/GameShell";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { getRegistrationMode } from "@/lib/live-world";
import { getLiveGameDateLabel } from "@/lib/live-world";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const mode = await getRegistrationMode();
  const gameDateLabel = await getLiveGameDateLabel();

  if (mode === "closed") {
    return (
      <GameShell gameDateLabel={gameDateLabel}>
        <div className="lo-page-title">
          <p className="lo-eyebrow">Account</p>
          <h1>Registration closed</h1>
          <p className="lo-page-sub">
            New accounts are not being accepted right now. Existing players can still sign in.
          </p>
        </div>
      </GameShell>
    );
  }

  const inviteOnly = mode === "invite";
  return (
    <GameShell gameDateLabel={gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Account</p>
        <h1>{inviteOnly ? "Join by invitation" : "Create an account"}</h1>
        <p className="lo-page-sub">
          {inviteOnly
            ? "Registration requires an invitation from the host."
            : "Choose a username, email, and password. No invitation is required."}
        </p>
      </div>
      <div className="lo-card" style={{ maxWidth: 420 }}>
        <Suspense fallback={<p>Loading…</p>}>
          <RegisterForm inviteOnly={inviteOnly} />
        </Suspense>
      </div>
    </GameShell>
  );
}
