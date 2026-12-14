"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CAMPAIGN_ACTION_CATALOGUE, CAMPAIGN_GEO_SCOPES } from "@lorsain/sim-core";

export function CampaignPanel({
  electionId,
  status,
  isCandidate,
  actionsRemaining,
  blocArchetypes = [],
  initialFunds = 0,
  initialVolunteers = 0,
}: {
  electionId: string;
  status: string;
  isCandidate: boolean;
  /** Optional — shown when known from the server page */
  actionsRemaining?: number | null;
  /** Authoritative voter-bloc archetypes for this constituency (if any). */
  blocArchetypes?: string[];
  initialFunds?: number;
  initialVolunteers?: number;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [geoScope, setGeoScope] = useState<"home" | "regional" | "broad">("home");
  const [blocArchetype, setBlocArchetype] = useState("");
  const [funds, setFunds] = useState(initialFunds);
  const [volunteers, setVolunteers] = useState(initialVolunteers);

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
      body: JSON.stringify({
        action,
        geoScope,
        blocArchetype: blocArchetype || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(null);
    if (!res.ok) {
      setError(data.error ?? "Action failed");
      return;
    }
    const beforeFunds = funds;
    const beforeVol = volunteers;
    if (data.resources) {
      if (typeof data.resources.funds === "number") setFunds(data.resources.funds);
      if (typeof data.resources.volunteers === "number") setVolunteers(data.resources.volunteers);
    }
    const label =
      CAMPAIGN_ACTION_CATALOGUE.find((a) => a.id === action)?.label ??
      action.replaceAll("_", " ");
    const afterFunds =
      typeof data.resources?.funds === "number" ? data.resources.funds : funds;
    const afterVol =
      typeof data.resources?.volunteers === "number" ? data.resources.volunteers : volunteers;
    const dFunds = afterFunds - beforeFunds;
    const dVol = afterVol - beforeVol;
    const moneyBit =
      Math.abs(dFunds) >= 0.05
        ? ` Funds ${dFunds >= 0 ? "+" : ""}${dFunds.toFixed(1)} → ${afterFunds.toFixed(1)}.`
        : "";
    const volBit =
      Math.abs(dVol) >= 0.05
        ? ` Volunteers ${dVol >= 0 ? "+" : ""}${dVol.toFixed(1)} → ${afterVol.toFixed(1)}.`
        : "";
    const effectBit =
      typeof data.effectSummary === "string"
        ? ` ${data.effectSummary}`
        : data.effects
          ? " Differentiated campaign effects applied to this race (not a guaranteed poll shift)."
          : "";
    const apBit =
      typeof data.remainingActions === "number"
        ? ` ${data.remainingActions} actions remain this month.`
        : "";
    setInfo(`${label} recorded.${moneyBit}${volBit}${effectBit}${apBit}`);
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
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {typeof actionsRemaining === "number" ? (
            <div className="lo-campaign-resource" aria-live="polite">
              <span className="lo-campaign-resource-label">Actions left</span>
              <span className="lo-campaign-resource-value">{actionsRemaining}</span>
            </div>
          ) : null}
          {isCandidate ? (
            <>
              <div className="lo-campaign-resource" aria-live="polite">
                <span className="lo-campaign-resource-label">Funds</span>
                <span className="lo-campaign-resource-value">{funds.toFixed(1)}</span>
              </div>
              <div className="lo-campaign-resource" aria-live="polite">
                <span className="lo-campaign-resource-label">Volunteers</span>
                <span className="lo-campaign-resource-value">{volunteers.toFixed(1)}</span>
              </div>
            </>
          ) : null}
        </div>
      </div>
      {isCandidate && status === "campaign" ? (
        <p className="lo-muted" style={{ fontSize: "0.82rem", marginTop: 0 }}>
          Fundraising builds a war chest that strengthens advertising. Volunteers improve canvassing
          and rallies.
        </p>
      ) : null}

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
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 12 }}>
            <label style={{ fontSize: "0.85rem" }}>
              Geographic focus
              <select
                className="lo-input"
                value={geoScope}
                onChange={(e) => setGeoScope(e.target.value as typeof geoScope)}
                style={{ display: "block", marginTop: 4 }}
              >
                {CAMPAIGN_GEO_SCOPES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            {blocArchetypes.length > 0 ? (
              <label style={{ fontSize: "0.85rem" }}>
                Voter bloc focus (optional)
                <select
                  className="lo-input"
                  value={blocArchetype}
                  onChange={(e) => setBlocArchetype(e.target.value)}
                  style={{ display: "block", marginTop: 4 }}
                >
                  <option value="">General electorate</option>
                  {blocArchetypes.map((b) => (
                    <option key={b} value={b}>
                      {b.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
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
                    aria-label={`${a.label} (${a.cost} AP)`}
                  >
                    {pending === a.id ? "Working…" : a.label}
                    <span className="lo-muted" style={{ marginLeft: 6, fontWeight: 500 }}>
                      · {a.cost} AP
                    </span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {status === "voting" || status === "closed" ? (
        <button type="button" className="lo-btn lo-btn-ghost" disabled={!!pending} onClick={resolve}>
          Resolve (admin/debug)
        </button>
      ) : null}
    </div>
  );
}
