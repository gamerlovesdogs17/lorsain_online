import { Suspense } from "react";
import { GameShell } from "@/components/shell/GameShell";
import { RegisterForm } from "@/components/auth/RegisterForm";

function inviteOnlyFromEnv() {
  const mode = (process.env.AUTH_MODE ?? "").trim().toLowerCase();
  if (mode === "invite") return true;
  if (mode === "email") return false;
  return process.env.NODE_ENV === "production";
}

export default function RegisterPage() {
  const inviteOnly = inviteOnlyFromEnv();
  return (
    <GameShell>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Account</p>
        <h1>{inviteOnly ? "Join by invitation" : "Register"}</h1>
        <p className="lo-page-sub">
          {inviteOnly
            ? "Lorsain Online is invite-only. Use the token from your host — no external email delivery is required for activation."
            : "Create a player account. Character creation follows after email verification."}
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
