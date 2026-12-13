"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CAMPAIGN_ACTION_CATALOGUE } from "@lorsain/sim-core";

export function CampaignPanel({
  electionId,
  status,
  isCandidate,
  actionsRemaining,
}: {
  electionId: string;
  status: string;
  isCandidate: boolean;
  /** Optional — shown when known from the server page */
  actionsRemaining?: number | null;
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
    setInfo(`Action recorded. Actions left this month: ${data.remainingActions}`);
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
    <div className="lo-campaign-desk">
      <div className="lo-campaign-desk-head">
        <div>
          <p className="lo-eyebrow" style={{ marginBottom: 4 }}>
            Campaign desk
          </p>
          <h2 style={{ fontSize: "1.05rem", margin: 0 }}>Political activity</h2>
          <p className="lo-muted" style={{ margin: "6px 0 0", fontSize: "0.85rem" }}>
            Actions consume this month&apos;s political allowance and nudge published race dynamics.
            Repeated actions of the same type yield diminishing returns.
          </p>
        </div>
        {typeof actionsRemaining === "number" ? (
          <div className="lo-campaign-resource" aria-live="polite">
            <span className="lo-campaign-resource-label">Actions left</span>
            <span className="lo-campaign-resource-value">{actionsRemaining}</span>
          </div>
        ) : null}
      </div>

      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      {info ? (
        <p className="lo-muted" style={{ fontSize: "0.85rem" }} role="status">
          {info}
        </p>
      ) : null}

      {status === "filing" && !isCandidate ? (
        <button type="button" className="lo-btn lo-btn-primary" disabled={!!pending} onClick={file}>
          File candidacy
        </button>
      ) : null}

      {status === "campaign" && isCandidate ? (
        <ul className="lo-campaign-action-list">
          {CAMPAIGN_ACTION_CATALOGUE.map((a) => (
            <li key={a.id} className="lo-campaign-action">
              <div className="lo-campaign-action-main">
                <span className="lo-campaign-action-title">{a.label}</span>
                <span className="lo-campaign-action-blurb">{a.blurb}</span>
                <span className="lo-campaign-action-hint">{a.bestWhen}</span>
              </div>
              <div className="lo-campaign-action-side">
                <span className="lo-campaign-action-cost">{a.cost} AP</span>
                <button
                  type="button"
                  className="lo-btn lo-btn-ghost lo-btn-compact"
                  disabled={!!pending}
                  onClick={() => act(a.id)}
                >
                  {pending === a.id ? "Working…" : "Run"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {status === "voting" || status === "closed" ? (
        <button type="button" className="lo-btn lo-btn-ghost" disabled={!!pending} onClick={resolve}>
          Resolve (admin/debug)
        </button>
      ) : null}
    </div>
  );
}
