import { GameShell } from "@/components/shell/GameShell";
import { RegisterForm } from "@/components/auth/RegisterForm";

export default function RegisterPage() {
  return (
    <GameShell>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Account</p>
        <h1>Register</h1>
        <p className="lo-page-sub">Create a player account. Character creation follows after email verification.</p>
      </div>
      <div className="lo-card" style={{ maxWidth: 420 }}>
        <RegisterForm />
      </div>
    </GameShell>
  );
}
