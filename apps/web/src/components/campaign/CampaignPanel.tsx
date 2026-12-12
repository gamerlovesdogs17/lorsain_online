"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const ACTIONS = [
  { id: "canvass", label: "Canvass constituency", blurb: "Doorstep outreach in the district" },
  { id: "rally", label: "Campaign rally", blurb: "Public appearance with stronger but diminishing returns" },
  { id: "advertise", label: "Advertise", blurb: "Paid visibility in the district" },
  { id: "fundraise", label: "Fundraise", blurb: "Small support bump; builds capacity" },
  { id: "issue_position", label: "Issue campaigning", blurb: "Push a salient policy message" },
  { id: "endorse_peer", label: "Seek endorsements", blurb: "Court public support from other politicians" },
  { id: "regional_tour", label: "Regional tour", blurb: "Broader geography push" },
] as const;

export function CampaignPanel({
  electionId,
  status,
  isCandidate,
}: {
  electionId: string;
  status: string;
  isCandidate: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  async function file() {
    setPending("file");
    setError(null);
    const res = await fetch(`/api/elections/${electionId}/file`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setPending(null);
    if (!res.ok) {
      setError(data.error ?? "Filing failed");
      return;
    }
    setInfo("Candidacy filed.");
    router.refresh();
  }

  async function act(action: string) {
    setPending(action);
    setError(null);
    const res = await fetch(`/api/elections/${electionId}/campaign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(null);
    if (!res.ok) {
      setError(data.error ?? "Action failed");
      return;
    }
    setInfo(`Action recorded. Actions left this tick: ${data.remainingActions}`);
    router.refresh();
  }

  async function resolve() {
    setPending("resolve");
    const res = await fetch(`/api/elections/${electionId}/resolve`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setPending(null);
    if (!res.ok) {
      setError(data.error ?? "Resolve failed");
      return;
    }
    router.refresh();
  }

  return (
    <div>
      <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Your actions</h2>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      {info ? (
        <p style={{ color: "var(--color-text-muted)", fontSize: "0.85rem" }} role="status">
          {info}
        </p>
      ) : null}

      {status === "filing" && !isCandidate ? (
        <button type="button" className="lo-btn lo-btn-primary" disabled={!!pending} onClick={file}>
          File candidacy
        </button>
      ) : null}

      {status === "campaign" && isCandidate ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {ACTIONS.map((a) => (
            <button
              key={a.id}
              type="button"
              className="lo-btn lo-btn-ghost"
              style={{ textAlign: "left" }}
              disabled={!!pending}
              onClick={() => act(a.id)}
            >
              <strong>{a.label}</strong>
              <div style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>{a.blurb}</div>
            </button>
          ))}
        </div>
      ) : null}

      {status === "awaiting_count" || status === "voting" ? (
        <button type="button" className="lo-btn lo-btn-primary" disabled={!!pending} onClick={resolve}>
          Process election (after deadline)
        </button>
      ) : null}

      {status === "resolved" ? (
        <p style={{ margin: 0, color: "var(--color-text-muted)" }}>Election resolved.</p>
      ) : null}
    </div>
  );
}
