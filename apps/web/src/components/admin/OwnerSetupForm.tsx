"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export function OwnerSetupForm({ adminPath }: { adminPath: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<boolean | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [bootstrapSecret, setBootstrapSecret] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    fetch("/api/auth/owner-bootstrap")
      .then((r) => r.json())
      .then((d) => {
        setOpen(Boolean(d.open));
        setReason(d.reason ?? null);
      })
      .catch(() => {
        setOpen(false);
        setReason("unavailable");
      });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res = await fetch("/api/auth/owner-bootstrap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bootstrapSecret, username, email, password }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Could not create owner");
      return;
    }
    router.push(adminPath);
    router.refresh();
  }

  return (
    <main className="lo-auth-page" style={{ maxWidth: 420, margin: "3rem auto", padding: "0 1rem" }}>
      <p className="lo-eyebrow">Initial setup</p>
      <h1 style={{ fontFamily: "var(--font-display)", fontSize: "1.75rem" }}>Owner account</h1>
      <p style={{ color: "var(--color-text-secondary)", fontSize: "0.95rem" }}>
        One-time registration using the <code>OWNER_BOOTSTRAP_SECRET</code> from Render. No invite
        required. After success, this path closes permanently.
      </p>

      {open === null ? (
        <p>Checking bootstrap status…</p>
      ) : !open ? (
        <div className="lo-card">
          <p>Owner bootstrap is closed ({reason ?? "unavailable"}).</p>
          <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            If an owner already exists, sign in normally. Recovery requires clearing the owner
            account and setting <code>OWNER_BOOTSTRAP_REOPEN=true</code> with a fresh secret  -  see
            the deployment guide.
          </p>
          <Link href="/login" className="lo-btn lo-btn-primary">
            Sign in
          </Link>
        </div>
      ) : (
        <form className="lo-card" onSubmit={submit}>
          <label className="lo-field">
            <span>Bootstrap secret</span>
            <input
              className="lo-input"
              type="password"
              autoComplete="off"
              value={bootstrapSecret}
              onChange={(e) => setBootstrapSecret(e.target.value)}
              required
              minLength={32}
            />
          </label>
          <label className="lo-field">
            <span>Username</span>
            <input
              className="lo-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              pattern="[A-Za-z0-9_]{3,32}"
            />
          </label>
          <label className="lo-field">
            <span>Email (private)</span>
            <input
              className="lo-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="lo-field">
            <span>Password (min 10)</span>
            <input
              className="lo-input"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={10}
            />
          </label>
          <button type="submit" className="lo-btn lo-btn-primary" disabled={pending}>
            Create owner account
          </button>
          {error ? (
            <p className="lo-form-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      )}
    </main>
  );
}
