"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatCooldownRemaining } from "@lorsain/content/leadership-challenge";

type Member = { id: string; fullName: string; role: string; isNpc: boolean };

export function PartyLeadershipPanel({
  partyId,
  myRole,
  members,
  nominationLabel,
  challengeCopy,
  memberChallengeAllowed,
  cooldownRemainingMs = 0,
  cooldownHoursConfigured = 72,
}: {
  partyId: string;
  myRole: string | null;
  members: Member[];
  nominationLabel: string;
  challengeCopy: string;
  memberChallengeAllowed: boolean;
  /** Active-time remaining before another member challenge may open. */
  cooldownRemainingMs?: number;
  cooldownHoursConfigured?: number;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const isLeader = myRole === "leader";
  const isMember = Boolean(myRole);
  const hasLeader = members.some((m) => m.role === "leader");
  const canCallAsLeader = isLeader;
  const cooldownActive =
    memberChallengeAllowed && !isLeader && cooldownHoursConfigured > 0 && cooldownRemainingMs > 0;
  const canChallengeAsMember = isMember && memberChallengeAllowed && hasLeader && !cooldownActive;
  const canOpenVacancy = isMember && !hasLeader;

  async function setRole(targetPoliticianId: string, role: string) {
    setPending(true);
    setError(null);
    setNote(null);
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

  async function openContest(reason: "vacancy" | "challenge") {
    setPending(true);
    setError(null);
    setNote(null);
    const res = await fetch("/api/commands/open-leadership-contest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ partyId, reason }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Failed to open contest");
      return;
    }
    setNote(typeof data.note === "string" ? data.note : "Contest prepared.");
    router.refresh();
  }

  return (
    <div className="lo-card" style={{ marginBottom: 16 }}>
      <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Leadership &amp; contests</h2>
      <p style={{ margin: "0 0 8px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
        Nomination rule: {nominationLabel}. Leadership is political authority — not absolute control
        over other players.
      </p>
      <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
        {challengeCopy}
      </p>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      {note ? (
        <p className="lo-muted" role="status">
          {note}
        </p>
      ) : null}
      {cooldownActive ? (
        <p className="lo-muted" role="status" style={{ margin: "0 0 12px" }}>
          Member challenge cooldown: about {formatCooldownRemaining(cooldownRemainingMs)} remaining.
          Vacancy contests (if leadership becomes empty) are not blocked. Paused time does not count.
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
          {myRole ? `Your role: ${myRole}.` : "Join this party to participate in leadership contests."}
        </p>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        {canOpenVacancy ? (
          <button
            type="button"
            className="lo-btn lo-btn-primary"
            disabled={pending}
            onClick={() => void openContest("vacancy")}
          >
            Open vacancy contest
          </button>
        ) : null}
        {canChallengeAsMember || canCallAsLeader ? (
          <button
            type="button"
            className="lo-btn lo-btn-primary"
            disabled={pending || !hasLeader}
            onClick={() => void openContest("challenge")}
          >
            {canCallAsLeader ? "Call leadership election" : "Challenge current leader"}
          </button>
        ) : null}
        {isMember && memberChallengeAllowed && hasLeader && cooldownActive ? (
          <button type="button" className="lo-btn lo-btn-ghost" disabled>
            Challenge on cooldown
          </button>
        ) : null}
      </div>

      {!isMember ? (
        <p style={{ margin: "8px 0 0", fontSize: "0.78rem", color: "var(--color-text-muted)" }}>
          You are not a member of this party, so leadership contests are unavailable.
        </p>
      ) : null}
      {isMember && hasLeader && !canChallengeAsMember && !canCallAsLeader && !cooldownActive ? (
        <p style={{ margin: "8px 0 0", fontSize: "0.78rem", color: "var(--color-text-muted)" }}>
          Under this party&apos;s rules, only the sitting leader can call a leadership election while
          the office is occupied.
        </p>
      ) : null}
      <p style={{ margin: "8px 0 0", fontSize: "0.78rem", color: "var(--color-text-muted)" }}>
        Preparing a contest (opening filing) is allowed while the world awaits launch or is paused.
        Casting ballots and resolving contests remain blocked until the world is running. Filing a
        candidacy in an already-open contest does not start a new challenge cooldown.
      </p>
    </div>
  );
}
