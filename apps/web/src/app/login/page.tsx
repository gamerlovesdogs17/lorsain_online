import { GameShell } from "@/components/shell/GameShell";
import { LoginForm } from "@/components/auth/LoginForm";

export default function LoginPage() {
  return (
    <GameShell>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Account</p>
        <h1>Sign in</h1>
        <p className="lo-page-sub">Return to the Republic of Terena.</p>
      </div>
      <div className="lo-card" style={{ maxWidth: 420 }}>
        <LoginForm />
      </div>
    </GameShell>
  );
}
