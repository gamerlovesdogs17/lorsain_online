"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

export function RegisterForm({ inviteOnly = false }: { inviteOnly?: boolean }) {
  const router = useRouter();
  const search = useSearchParams();
  const presetInvite = search.get("invite") ?? "";
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const fd = new FormData(e.currentTarget);
    const payload: Record<string, string> = {
      username: String(fd.get("username") ?? ""),
      email: String(fd.get("email") ?? ""),
      password: String(fd.get("password") ?? ""),
    };
    if (inviteOnly) {
      payload.inviteToken = String(fd.get("inviteToken") ?? "");
    }

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Registration failed");
        setPending(false);
        return;
      }
      if (data.verificationRequired) {
        router.push("/verify-email");
      } else {
        router.push("/agenda");
      }
      router.refresh();
    } catch {
      setError("Network error. Check that the service is available.");
      setPending(false);
    }
  }

  return (
    <form className="lo-form" onSubmit={onSubmit} noValidate>
      {inviteOnly ? (
        <label className="lo-field">
          <span>Invitation token</span>
          <input
            name="inviteToken"
            required
            minLength={16}
            defaultValue={presetInvite}
            autoComplete="off"
            spellCheck={false}
          />
          <span className="lo-field-hint">Provided by the host.</span>
        </label>
      ) : null}
      <label className="lo-field">
        <span>Username</span>
        <input
          name="username"
          autoComplete="username"
          required
          minLength={3}
          maxLength={32}
          pattern="[A-Za-z0-9_]+"
        />
      </label>
      <label className="lo-field">
        <span>Email</span>
        <input name="email" type="email" autoComplete="email" required />
        <span className="lo-field-hint">Used for account identity. External verification is not required.</span>
      </label>
      <label className="lo-field">
        <span>Password</span>
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={10}
          maxLength={128}
        />
        <span className="lo-field-hint">At least 10 characters.</span>
      </label>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="lo-btn lo-btn-primary" disabled={pending}>
        {pending ? "Creating…" : "Create account"}
      </button>
      <p className="lo-form-footer">
        Already registered? <Link href="/login">Sign in</Link>
      </p>
    </form>
  );
}
