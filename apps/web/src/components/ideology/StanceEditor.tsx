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
  /**
   * Persist only intentionally modified positions.
   * `null` clears a previously persisted position (unset ≠ 0).
   */
  onSave: (
    positions: Record<string, number | null>,
  ) => Promise<{ ok: boolean; error?: string }>;
  /** Optional party platform to copy as draft preset. */
  partyPreset?: Record<string, number> | null;
  title?: string;
  description?: string;
  /** When false (default), do not warn about ideology-change penalties. */
  personalChangePenaltyEnabled?: boolean;
  /** Draft-only mode: never call onSave; expose draft via onDraftChange. */
  draftOnly?: boolean;
  onDraftChange?: (draft: Record<string, number | null>) => void;
};

function buildDisplayFromSaved(saved: Record<string, number>): Record<string, number | ""> {
  const next: Record<string, number | ""> = {};
  for (const issue of CANON_ISSUES) {
    const v = saved[issue.id];
    if (v == null || !Number.isFinite(v)) next[issue.id] = "";
    else next[issue.id] = nearestDisplayOption(v, STANCE_OPTIONS[issue.id] ?? []);
  }
  return next;
}

export function StanceEditor({
  initialPositions,
  onSave,
  partyPreset = null,
  title = "Political positions",
  description = "Select named positions on Terena’s national issue catalogue. Scores use a −10 to +10 public scale.",
  personalChangePenaltyEnabled = false,
  draftOnly = false,
  onDraftChange,
}: Props) {
  /** Display selections (nearest dropdown rung). Opening the editor does NOT mark dirty. */
  const [draftDisplay, setDraftDisplay] = useState<Record<string, number | "">>(() =>
    buildDisplayFromSaved(initialPositions),
  );
  /** Issue ids the player explicitly changed in this session (including unset). */
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  /**
   * For touched issues: exact internal value to save (from dropdown), or null if unset.
   * Untouched issues keep original persisted precision and are omitted from save.
   */
  const [overrides, setOverrides] = useState<Record<string, number | null>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [baseline, setBaseline] = useState(initialPositions);

  // Reset only when the saved baseline identity meaningfully changes (not a new {} each render).
  const initialKey = useMemo(
    () =>
      Object.keys(initialPositions)
        .sort()
        .map((k) => `${k}:${initialPositions[k]}`)
        .join("|"),
    [initialPositions],
  );

  useEffect(() => {
    setBaseline(initialPositions);
    setDraftDisplay(buildDisplayFromSaved(initialPositions));
    setTouched(new Set());
    setOverrides({});
    // intentionally key off serialized baseline, not object identity
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialPositions paired with initialKey
  }, [initialKey]);

  /** Effective draft for orientation preview: untouched keep exact saved; touched use override. */
  const draftInternal = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const issue of CANON_ISSUES) {
      if (touched.has(issue.id)) {
        out[issue.id] = overrides[issue.id] ?? null;
      } else {
        const v = baseline[issue.id];
        out[issue.id] = v == null || !Number.isFinite(v) ? null : v;
      }
    }
    return out;
  }, [baseline, overrides, touched]);

  useEffect(() => {
    onDraftChange?.(draftInternal);
  }, [draftInternal, onDraftChange]);

  const dirty = touched.size > 0;

  function markChange(issueId: string, displayOrEmpty: number | "") {
    setTouched((prev) => new Set(prev).add(issueId));
    setDraftDisplay((prev) => ({ ...prev, [issueId]: displayOrEmpty }));
    setOverrides((prev) => ({
      ...prev,
      [issueId]: displayOrEmpty === "" ? null : toInternalScale(Number(displayOrEmpty)),
    }));
    setMessage(null);
    setError(null);
  }

  function revertIssue(issueId: string) {
    setTouched((prev) => {
      const next = new Set(prev);
      next.delete(issueId);
      return next;
    });
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[issueId];
      return next;
    });
    const v = baseline[issueId];
    setDraftDisplay((prev) => ({
      ...prev,
      [issueId]:
        v == null || !Number.isFinite(v)
          ? ""
          : nearestDisplayOption(v, STANCE_OPTIONS[issueId] ?? []),
    }));
  }

  function resetDraft() {
    setDraftDisplay(buildDisplayFromSaved(baseline));
    setTouched(new Set());
    setOverrides({});
    setMessage("Draft reset to saved positions.");
    setError(null);
  }

  async function saveAll() {
    if (draftOnly || !dirty) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const payload: Record<string, number | null> = {};
      for (const id of touched) {
        payload[id] = overrides[id] ?? null;
      }
      const res = await onSave(payload);
      if (!res.ok) {
        setError(res.error ?? "Could not save positions.");
        return;
      }
      // Merge into local baseline without rewriting untouched precision
      const nextBaseline = { ...baseline };
      for (const [id, v] of Object.entries(payload)) {
        if (v == null) delete nextBaseline[id];
        else nextBaseline[id] = v;
      }
      setBaseline(nextBaseline);
      setDraftDisplay(buildDisplayFromSaved(nextBaseline));
      setTouched(new Set());
      setOverrides({});
      setMessage("Positions saved.");
    } catch {
      setError("Network error while saving.");
    } finally {
      setBusy(false);
    }
  }

  function applyParty() {
    if (!partyPreset) return;
    const nextDisplay: Record<string, number | ""> = { ...draftDisplay };
    const nextOverrides: Record<string, number | null> = { ...overrides };
    const nextTouched = new Set(touched);
    for (const issue of CANON_ISSUES) {
      const v = partyPreset[issue.id];
      if (v == null || !Number.isFinite(v)) continue;
      const display = nearestDisplayOption(v, STANCE_OPTIONS[issue.id] ?? []);
      nextDisplay[issue.id] = display;
      nextOverrides[issue.id] = toInternalScale(display);
      nextTouched.add(issue.id);
    }
    setDraftDisplay(nextDisplay);
    setOverrides(nextOverrides);
    setTouched(nextTouched);
    setMessage("Party platform applied as a draft — review and save (or reset).");
  }

  function applyBroadPreset(preset: Partial<Record<BroadDimensionId, number>>) {
    const filled = positionsFromBroadPreset(preset);
    const nextDisplay: Record<string, number | ""> = { ...draftDisplay };
    const nextOverrides: Record<string, number | null> = { ...overrides };
    const nextTouched = new Set(touched);
    for (const issue of CANON_ISSUES) {
      const v = filled[issue.id];
      if (v == null) continue;
      const display = nearestDisplayOption(v, STANCE_OPTIONS[issue.id] ?? []);
      nextDisplay[issue.id] = display;
      nextOverrides[issue.id] = toInternalScale(display);
      nextTouched.add(issue.id);
    }
    setDraftDisplay(nextDisplay);
    setOverrides(nextOverrides);
    setTouched(nextTouched);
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
          {personalChangePenaltyEnabled ? (
            <p className="lo-muted" style={{ margin: "6px 0 0" }}>
              Artificial ideological change penalties are enabled for this world. Large shifts may
              incur gameplay costs when those mechanics are active.
            </p>
          ) : (
            <p className="lo-muted" style={{ margin: "6px 0 0" }}>
              You can refine or change positions freely. Holding a position may still affect voter
              alignment and party reactions — that is normal politics, not a change penalty.
            </p>
          )}
        </div>
        <div className="lo-stance-actions">
          {partyPreset ? (
            <button type="button" className="lo-btn lo-btn-ghost lo-btn-compact" onClick={applyParty} disabled={busy}>
              Apply party platform
            </button>
          ) : null}
          <button
            type="button"
            className="lo-btn lo-btn-ghost lo-btn-compact"
            disabled={busy}
            onClick={() => applyBroadPreset({ economic: 0.55, social: 0.25, foreign: 0.15, institutional: 0.35 })}
          >
            Social democrat preset
          </button>
          <button
            type="button"
            className="lo-btn lo-btn-ghost lo-btn-compact"
            disabled={busy}
            onClick={() =>
              applyBroadPreset({ economic: -0.45, social: -0.25, foreign: 0.35, institutional: -0.25 })
            }
          >
            Liberal-conservative preset
          </button>
          {dirty ? (
            <button type="button" className="lo-btn lo-btn-ghost lo-btn-compact" disabled={busy} onClick={resetDraft}>
              Reset draft
            </button>
          ) : null}
          {!draftOnly ? (
            <button
              type="button"
              className="lo-btn lo-btn-primary lo-btn-compact"
              disabled={!dirty || busy}
              onClick={() => void saveAll()}
            >
              {busy ? "Saving…" : "Save positions"}
            </button>
          ) : null}
        </div>
      </header>

      {message ? <p className="lo-stance-msg">{message}</p> : null}
      {error ? <p className="lo-stance-err">{error}</p> : null}
      {dirty ? (
        <p className="lo-muted">
          Unsaved changes on {touched.size} issue{touched.size === 1 ? "" : "s"}. Untouched positions
          keep their exact stored values.
        </p>
      ) : null}

      <div className="lo-stance-orient-block" style={{ marginBottom: 14 }}>
        <h3 style={{ fontSize: "0.95rem", marginTop: 0 }}>Derived orientations</h3>
        <p className="lo-muted" style={{ marginTop: 0 }}>
          Summaries are calculated from detailed positions. Missing values are not treated as
          neutral. Incomplete dimensions are marked provisional.
        </p>
        <OrientationSummary positions={draftInternal} />
      </div>

      {groups.map((group) => (
        <div key={group.id} className="lo-stance-group">
          <h3 style={{ fontSize: "1rem", marginTop: 0 }}>{group.title}</h3>
          <ul className="lo-stance-list">
            {group.issues.map((issue) => {
              const opts = STANCE_OPTIONS[issue.id] ?? [];
              const selected = draftDisplay[issue.id] ?? "";
              const score =
                selected === "" ? null : toDisplayScale(toInternalScale(Number(selected)));
              const isTouched = touched.has(issue.id);
              const savedExact = baseline[issue.id];
              return (
                <li key={issue.id} className="lo-stance-row">
                  <div className="lo-stance-issue">
                    <strong>{issue.name}</strong>
                    <span className="lo-muted">
                      {issue.low} (−10) ↔ {issue.high} (+10)
                    </span>
                    <span className="lo-muted">{issue.description}</span>
                    {savedExact != null && !isTouched ? (
                      <span className="lo-muted lo-tabular" style={{ fontSize: "0.8rem" }}>
                        Stored {formatSignedDisplay(toDisplayScale(savedExact))} (exact)
                      </span>
                    ) : null}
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
                          markChange(issue.id, raw === "" ? "" : Number(raw));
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
                    {isTouched ? (
                      <button
                        type="button"
                        className="lo-btn lo-btn-ghost lo-btn-compact"
                        disabled={busy}
                        onClick={() => revertIssue(issue.id)}
                      >
                        Revert
                      </button>
                    ) : null}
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
