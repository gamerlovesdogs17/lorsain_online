"use client";

import { useEffect, useMemo, useState } from "react";
import { CANON_ISSUES } from "@lorsain/content/issues";
import {
  STANCE_OPTIONS,
  formatSignedDisplay,
  issuesGroupedForUi,
  nearestDisplayOption,
  positionsFromBroadPreset,
  toDisplayScale,
  toInternalScale,
  type BroadDimensionId,
} from "@lorsain/content/stance-registry";
import { OrientationSummary } from "./OrientationSummary";

type Props = {
  /** Current saved internal −1..+1 map (missing keys = unset). */
  initialPositions: Record<string, number>;
  /** Persist one or many positions. Values are internal −1..+1. */
  onSave: (positions: Record<string, number>) => Promise<{ ok: boolean; error?: string }>;
  /** Optional party platform to copy as preset. */
  partyPreset?: Record<string, number> | null;
  title?: string;
  description?: string;
};

export function StanceEditor({
  initialPositions,
  onSave,
  partyPreset = null,
  title = "Political positions",
  description = "Select named positions on Terena’s national issue catalogue. Scores use a −10 to +10 public scale.",
}: Props) {
  const [draftDisplay, setDraftDisplay] = useState<Record<string, number | "">>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const next: Record<string, number | ""> = {};
    for (const issue of CANON_ISSUES) {
      const v = initialPositions[issue.id];
      if (v == null || !Number.isFinite(v)) next[issue.id] = "";
      else next[issue.id] = nearestDisplayOption(v, STANCE_OPTIONS[issue.id] ?? []);
    }
    setDraftDisplay(next);
  }, [initialPositions]);

  const draftInternal = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const issue of CANON_ISSUES) {
      const d = draftDisplay[issue.id];
      out[issue.id] = d === "" || d == null ? null : toInternalScale(Number(d));
    }
    return out;
  }, [draftDisplay]);

  const dirty = useMemo(() => {
    for (const issue of CANON_ISSUES) {
      const saved = initialPositions[issue.id];
      const draft = draftInternal[issue.id];
      if (saved == null && draft == null) continue;
      if (saved == null || draft == null) return true;
      if (Math.abs(saved - draft) > 1e-9) return true;
    }
    return false;
  }, [draftInternal, initialPositions]);

  async function saveAll() {
    setBusy(true);
    setMessage(null);
    setError(null);
    const payload: Record<string, number> = {};
    for (const [id, v] of Object.entries(draftInternal)) {
      if (v != null) payload[id] = v;
    }
    const res = await onSave(payload);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? "Could not save positions.");
      return;
    }
    setMessage("Positions saved.");
  }

  function applyParty() {
    if (!partyPreset) return;
    const next: Record<string, number | ""> = { ...draftDisplay };
    for (const issue of CANON_ISSUES) {
      const v = partyPreset[issue.id];
      if (v == null || !Number.isFinite(v)) continue;
      next[issue.id] = nearestDisplayOption(v, STANCE_OPTIONS[issue.id] ?? []);
    }
    setDraftDisplay(next);
    setMessage("Party platform applied as a draft — review and save.");
  }

  function applyBroadPreset(preset: Partial<Record<BroadDimensionId, number>>) {
    const filled = positionsFromBroadPreset(preset);
    const next: Record<string, number | ""> = { ...draftDisplay };
    for (const issue of CANON_ISSUES) {
      const v = filled[issue.id];
      if (v == null) continue;
      next[issue.id] = nearestDisplayOption(v, STANCE_OPTIONS[issue.id] ?? []);
    }
    setDraftDisplay(next);
    setMessage("Ideological preset applied as a draft — review detailed positions and save.");
  }

  const groups = issuesGroupedForUi();

  return (
    <section className="lo-stance-editor">
      <header className="lo-stance-editor-head">
        <div>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <p className="lo-muted" style={{ margin: "6px 0 0" }}>
            {description}
          </p>
        </div>
        <div className="lo-stance-actions">
          {partyPreset ? (
            <button type="button" className="lo-btn lo-btn-ghost lo-btn-compact" onClick={applyParty}>
              Apply party platform
            </button>
          ) : null}
          <button
            type="button"
            className="lo-btn lo-btn-ghost lo-btn-compact"
            onClick={() => applyBroadPreset({ economic: 0.55, social: 0.25, foreign: 0.15, institutional: 0.2 })}
          >
            Social democrat preset
          </button>
          <button
            type="button"
            className="lo-btn lo-btn-ghost lo-btn-compact"
            onClick={() => applyBroadPreset({ economic: -0.45, social: -0.25, foreign: 0.35, institutional: -0.15 })}
          >
            Liberal-conservative preset
          </button>
          <button
            type="button"
            className="lo-btn lo-btn-primary lo-btn-compact"
            disabled={!dirty || busy}
            onClick={() => void saveAll()}
          >
            {busy ? "Saving…" : "Save positions"}
          </button>
        </div>
      </header>

      {message ? <p className="lo-stance-msg">{message}</p> : null}
      {error ? <p className="lo-stance-err">{error}</p> : null}
      {dirty ? <p className="lo-muted">Unsaved changes.</p> : null}

      <div className="lo-card" style={{ marginBottom: 14 }}>
        <h3 style={{ fontSize: "0.95rem", marginTop: 0 }}>Derived orientations</h3>
        <p className="lo-muted" style={{ marginTop: 0 }}>
          Summaries are calculated from the detailed positions below. They are not stored separately.
        </p>
        <OrientationSummary positions={draftInternal} />
      </div>

      {groups.map((group) => (
        <div key={group.id} className="lo-card lo-stance-group">
          <h3 style={{ fontSize: "1rem", marginTop: 0 }}>{group.title}</h3>
          <ul className="lo-stance-list">
            {group.issues.map((issue) => {
              const opts = STANCE_OPTIONS[issue.id] ?? [];
              const selected = draftDisplay[issue.id] ?? "";
              const score =
                selected === "" ? null : toDisplayScale(toInternalScale(Number(selected)));
              return (
                <li key={issue.id} className="lo-stance-row">
                  <div className="lo-stance-issue">
                    <strong>{issue.name}</strong>
                    <span className="lo-muted">
                      {issue.low} (−10) ↔ {issue.high} (+10)
                    </span>
                    <span className="lo-muted">{issue.description}</span>
                  </div>
                  <div className="lo-stance-controls">
                    <label className="lo-stance-select-label">
                      <span className="lo-label">Position</span>
                      <select
                        className="lo-stance-select"
                        value={selected === "" ? "" : String(selected)}
                        disabled={busy}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setDraftDisplay((prev) => ({
                            ...prev,
                            [issue.id]: raw === "" ? "" : Number(raw),
                          }));
                        }}
                      >
                        <option value="">Not set</option>
                        {opts.map((o) => (
                          <option key={o.display} value={o.display}>
                            {o.label} ({formatSignedDisplay(o.display)})
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="lo-stance-meter" aria-hidden>
                      <span
                        className="lo-stance-meter-fill"
                        style={{
                          left: score == null ? "50%" : `${((score + 10) / 20) * 100}%`,
                        }}
                      />
                    </div>
                    <span className="lo-tabular lo-stance-score">
                      {score == null ? "—" : formatSignedDisplay(score)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
