"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  partyId: string;
  isMember: boolean;
  canJoin: boolean;
};

export function PartyActions({ partyId, isMember, canJoin }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function join() {
    setPending(true);
    setError(null);
    const res = await fetch("/api/commands/join-party", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ partyId }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Could not join");
      return;
    }
    router.refresh();
  }

  async function leave() {
    setPending(true);
    setError(null);
    const res = await fetch("/api/commands/leave-party", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ becomeUnaffiliated: true }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Could not leave");
      return;
    }
    router.refresh();
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {isMember ? (
        <button type="button" className="lo-btn lo-btn-ghost" disabled={pending} onClick={leave}>
          {pending ? "Leaving…" : "Leave party (become independent)"}
        </button>
      ) : canJoin ? (
        <button type="button" className="lo-btn lo-btn-primary" disabled={pending} onClick={join}>
          {pending ? "Joining…" : "Join party"}
        </button>
      ) : (
        <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          Sign in with a verified politician to join.
        </p>
      )}
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
