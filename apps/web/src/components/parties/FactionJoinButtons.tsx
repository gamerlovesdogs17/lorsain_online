"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function FactionJoinButtons({
  factions,
}: {
  factions: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function join(factionId: string) {
    setPending(factionId);
    setError(null);
    const res = await fetch("/api/commands/join-faction", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ factionId }),
    });
    setPending(null);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(typeof data.error === "string" ? data.error : "Could not join faction");
      return;
    }
    router.refresh();
  }

  return (
    <div style={{ marginBottom: 12 }}>
      <p className="lo-muted" style={{ marginBottom: 8 }}>
        Choose a faction within your party.
      </p>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {factions.map((f) => (
          <button
            key={f.id}
            type="button"
            className="lo-btn lo-btn-ghost"
            disabled={pending === f.id}
            onClick={() => join(f.id)}
          >
            Join {f.name}
          </button>
        ))}
      </div>
    </div>
  );
}
