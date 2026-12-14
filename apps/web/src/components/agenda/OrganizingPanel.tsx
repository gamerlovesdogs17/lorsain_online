"use client";

/**
 * Unelected / between-election organizing desk.
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0 (influence action presentation patterns)
 */

import { useState } from "react";

export type OrganizingPanelAction = {
  id: string;
  label: string;
  description: string;
  apCost: number;
  requiresParty: boolean;
  requiresAllyTarget: boolean;
};

export type OrganizingPanelProps = {
  actions: OrganizingPanelAction[];
  standing: {
    publicRecognition: number;
    constituencyFamiliarity: number;
    partyInfluence: number;
  };
  recognitionScore: number;
  hasParty: boolean;
  allyOptions?: Array<{ id: string; name: string }>;
};

function pct(n: number) {
  return `${Math.round(Math.max(0, Math.min(1, n)) * 100)}%`;
}

export function OrganizingPanel({
  actions,
  standing,
  recognitionScore,
  hasParty,
  allyOptions = [],
}: OrganizingPanelProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [allyId, setAllyId] = useState(allyOptions[0]?.id ?? "");
  const [localStanding, setLocalStanding] = useState(standing);
  const [localScore, setLocalScore] = useState(recognitionScore);

  async function run(actionId: string, needsAlly: boolean) {
    setBusy(actionId);
    setMessage(null);
    try {
      const res = await fetch("/api/commands/political-organize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actionId,
          allyPoliticianId: needsAlly ? allyId || undefined : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(typeof data.error === "string" ? data.error : "Action failed");
        return;
      }
      if (data.standing) setLocalStanding(data.standing);
      if (typeof data.recognitionScore === "number") setLocalScore(data.recognitionScore);
      const label = actions.find((a) => a.id === actionId)?.label ?? "Organizing";
      const scoreBit =
        typeof data.recognitionScore === "number"
          ? ` Recognition now ${Math.round(data.recognitionScore)}.`
          : "";
      const apBit =
        typeof data.remainingActions === "number"
          ? ` ${data.remainingActions} actions remain this month.`
          : "";
      setMessage(`${label} recorded.${scoreBit}${apBit}`);
    } catch {
      setMessage("Network error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section id="organize" className="lo-card" style={{ marginBottom: 12 }}>
      <p className="lo-eyebrow">Political organising</p>
      <h2 style={{ margin: "0 0 8px", fontFamily: "var(--font-serif)", fontSize: "1.15rem" }}>
        Build standing between elections
      </h2>
      <p className="lo-muted" style={{ marginTop: 0 }}>
        Recognition and local familiarity feed career readiness. Soft caps prevent early runaway
        advantages.
      </p>

      <dl className="lo-desk-stats" style={{ marginBottom: 14 }}>
        <div className="lo-desk-stat">
          <dt>Recognition</dt>
          <dd>{pct(localStanding.publicRecognition)}</dd>
        </div>
        <div className="lo-desk-stat">
          <dt>Constituency</dt>
          <dd>{pct(localStanding.constituencyFamiliarity)}</dd>
        </div>
        <div className="lo-desk-stat">
          <dt>Party influence</dt>
          <dd>{pct(localStanding.partyInfluence)}</dd>
        </div>
        <div className="lo-desk-stat">
          <dt>Composite</dt>
          <dd>{pct(localScore)}</dd>
        </div>
      </dl>

      {allyOptions.length > 0 ? (
        <label style={{ display: "block", marginBottom: 12, fontSize: "0.9rem" }}>
          Ally for support actions
          <select
            className="lo-input"
            value={allyId}
            onChange={(e) => setAllyId(e.target.value)}
            style={{ display: "block", marginTop: 4, width: "100%", maxWidth: 320 }}
          >
            {allyOptions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <ul className="lo-agenda-list" style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {actions.map((a) => {
          const blockedParty = a.requiresParty && !hasParty;
          const blockedAlly = a.requiresAllyTarget && !allyId;
          const disabled = Boolean(busy) || blockedParty || blockedAlly;
          return (
            <li
              key={a.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                alignItems: "flex-start",
                padding: "10px 0",
                borderTop: "1px solid color-mix(in srgb, var(--lo-navy) 12%, transparent)",
              }}
            >
              <div>
                <strong>{a.label}</strong>
                <p className="lo-muted" style={{ margin: "4px 0 0" }}>
                  {a.description}
                  {blockedParty ? " Join a party first." : ""}
                </p>
              </div>
              <button
                type="button"
                className="lo-btn lo-btn-compact"
                disabled={disabled}
                onClick={() => run(a.id, a.requiresAllyTarget)}
              >
                {busy === a.id ? "…" : `${a.apCost} AP`}
              </button>
            </li>
          );
        })}
      </ul>
      {message ? (
        <p className="lo-muted" style={{ marginTop: 10 }} role="status">
          {message}
        </p>
      ) : null}
    </section>
  );
}
