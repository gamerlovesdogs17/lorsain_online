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

function pp(n: number) {
  return Math.round(Math.max(0, Math.min(1, n)) * 100);
}

function deltaPp(before: number, after: number) {
  const d = pp(after) - pp(before);
  if (d === 0) return null;
  return `${d > 0 ? "+" : ""}${d} pp`;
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
    const beforeStanding = localStanding;
    const beforeScore = localScore;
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
      const nextStanding = data.standing ?? localStanding;
      const nextScore =
        typeof data.recognitionScore === "number" ? data.recognitionScore : localScore;
      if (data.standing) setLocalStanding(data.standing);
      if (typeof data.recognitionScore === "number") setLocalScore(data.recognitionScore);
      const label = actions.find((a) => a.id === actionId)?.label ?? "Organizing";
      const bits: string[] = [];
      const recog = deltaPp(beforeStanding.publicRecognition, nextStanding.publicRecognition);
      const fam = deltaPp(
        beforeStanding.constituencyFamiliarity,
        nextStanding.constituencyFamiliarity,
      );
      const party = deltaPp(beforeStanding.partyInfluence, nextStanding.partyInfluence);
      const overall = deltaPp(beforeScore, nextScore);
      if (recog) bits.push(`Recognition ${recog} → ${pct(nextStanding.publicRecognition)}`);
      if (fam)
        bits.push(
          `Constituency familiarity ${fam} → ${pct(nextStanding.constituencyFamiliarity)}`,
        );
      if (party) bits.push(`Party influence ${party} → ${pct(nextStanding.partyInfluence)}`);
      if (overall) bits.push(`Overall standing ${overall} → ${pct(nextScore)}`);
      const apBit =
        typeof data.remainingActions === "number"
          ? ` ${data.remainingActions} actions remain this month.`
          : "";
      setMessage(
        bits.length
          ? `${label} completed. ${bits.join(". ")}.${apBit}`
          : `${label} recorded.${apBit}`,
      );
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
        <strong>Recognition</strong> supports later public advancement where those pathways exist.{" "}
        <strong>Constituency familiarity</strong> strengthens local organising and home-race
        relevance. <strong>Party influence</strong> opens more organisational opportunities inside
        your party. Soft caps prevent early runaway advantages — no guaranteed electoral outcomes.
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
                aria-label={`${a.label} (${a.apCost} AP)`}
              >
                {busy === a.id ? "Working…" : a.label}
                <span className="lo-muted" style={{ marginLeft: 6, fontWeight: 500 }}>
                  · {a.apCost} AP
                </span>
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
