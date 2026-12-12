"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Member = { id: string; fullName: string; role: string; isNpc: boolean };

export function PartyLeadershipPanel({
  partyId,
  myRole,
  members,
  nominationLabel,
}: {
  partyId: string;
  myRole: string | null;
  members: Member[];
  nominationLabel: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const isLeader = myRole === "leader";

  async function setRole(targetPoliticianId: string, role: string) {
    setPending(true);
    setError(null);
    const res = await fetch("/api/commands/set-party-role", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ partyId, targetPoliticianId, role }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Failed");
      return;
    }
    router.refresh();
  }

  async function openContest() {
    setPending(true);
    const res = await fetch("/api/commands/open-leadership-contest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partyId,
        reason: members.some((m) => m.role === "leader") ? "challenge" : "vacancy",
      }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Failed");
      return;
    }
    router.refresh();
  }

  return (
    <div className="lo-card" style={{ marginBottom: 16 }}>
      <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Leadership & nominations</h2>
      <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
        Nomination rule: {nominationLabel}. Leadership is political authority  -  not absolute control over
        other players.
      </p>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      {isLeader ? (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          {members
            .filter((m) => !m.isNpc)
            .map((m) => (
              <li key={m.id} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ minWidth: 140 }}>
                  {m.fullName} · {m.role}
                </span>
                {["deputy", "whip", "spokesperson", "member"].map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="lo-btn lo-btn-ghost"
                    disabled={pending || m.role === r}
                    onClick={() => setRole(m.id, r)}
                  >
                    Make {r}
                  </button>
                ))}
              </li>
            ))}
        </ul>
      ) : (
        <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          {myRole ? `Your role: ${myRole}.` : "Join to participate in party organization."}
        </p>
      )}
      <button
        type="button"
        className="lo-btn lo-btn-ghost"
        style={{ marginTop: 12 }}
        disabled={pending}
        onClick={openContest}
      >
        Open leadership contest / vacancy
      </button>
      <p style={{ margin: "8px 0 0", fontSize: "0.78rem", color: "var(--color-text-muted)" }}>
        Preparing a contest (opening filing) is allowed while the world awaits launch or is paused.
        Casting ballots and resolving contests remain blocked until the world is running.
      </p>
    </div>
  );
}
