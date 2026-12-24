"use client";

import { useState } from "react";
import { governmentSystemLabel } from "@/lib/military/peaceTerm";
import { pillClass } from "@/components/ui/selectedState";
import { RegimeChangeHistory } from "./RegimeChangeHistory";
import type {
  ConventionDraft,
  ConventionDraftOptions,
  ConventionState,
  ScalarHistoryEntry,
} from "./RegimeHealthTab";

interface ScalarCardProps {
  label: string;
  value: number;
  band: string;
  history: ScalarHistoryEntry[];
  projection: number[] | null;
  currentTurn: number;
  color: "emerald" | "sky";
  testId: string;
}

/**
 * Compact scalar tile with a 24-history + 48-projection sparkline.
 * Solid stroke for history, dashed for projection, vertical "now" tick
 * separating them. Y-axis covers 0–100 so the visual scale is shared
 * between scalars.
 */
const CONVENTION_PHASE_LABEL: Record<ConventionState["phase"], string> = {
  announced: "Drafting",
  draft: "Draft submitted",
  ratification: "Ratification",
};

/**
 * A live convention: the draft form while the draft window is open, then the
 * locked terms and the turn the new constitution takes effect.
 */
export function ConventionStatus({
  convention,
  options,
  busy,
  onSubmitDraft,
}: {
  convention: ConventionState;
  options: ConventionDraftOptions | null;
  busy: boolean;
  onSubmitDraft: (draft: ConventionDraft) => Promise<void>;
}) {
  const electionTurn = convention.draftDeadlineTurn + convention.electionDelayTurns;
  return (
    <div className="mt-2 space-y-2 text-body-sm text-muted" data-testid="regime-convention-status">
      <p>
        Phase:{" "}
        <strong className="text-foreground">
          {CONVENTION_PHASE_LABEL[convention.phase] ?? convention.phase}
        </strong>{" "}
        · announced turn {convention.announcedAtTurn} · draft deadline turn{" "}
        {convention.draftDeadlineTurn}
      </p>
      {convention.phase === "announced" ? (
        options ? (
          <ConventionDraftForm
            convention={convention}
            options={options}
            busy={busy}
            onSubmit={onSubmitDraft}
          />
        ) : (
          <p>The draft form failed to load. Reload the page.</p>
        )
      ) : (
        <>
          <p>
            Draft:{" "}
            <strong className="text-foreground">
              {convention.targetSystem ? governmentSystemLabel(convention.targetSystem) : "unset"}
            </strong>
            , {convention.legacyReservation}% of the new legislature reserved for the ruling party,
            first election {convention.electionDelayTurns} turns after the deadline.
          </p>
          <p>
            {convention.phase === "draft"
              ? `Ratification starts on turn ${convention.draftDeadlineTurn}. `
              : "Ratification is under way. "}
            The country converts and calls its snap election on turn {electionTurn}.
          </p>
        </>
      )}
    </div>
  );
}

export function ConventionDraftForm({
  convention,
  options,
  busy,
  onSubmit,
}: {
  convention: ConventionState;
  options: ConventionDraftOptions;
  busy: boolean;
  onSubmit: (draft: ConventionDraft) => Promise<void>;
}) {
  const [targetSystem, setTargetSystem] = useState(options.targets[0] ?? "");
  const [legacyReservation, setLegacyReservation] = useState(
    Math.min(Math.max(convention.legacyReservation, 0), options.legacyReservationMax)
  );
  const [electionDelayTurns, setElectionDelayTurns] = useState(
    options.electionDelays.includes(convention.electionDelayTurns)
      ? convention.electionDelayTurns
      : (options.electionDelays[0] ?? convention.electionDelayTurns)
  );
  // Submitting is final, so the first press only asks for confirmation.
  const [confirming, setConfirming] = useState(false);

  if (options.targets.length === 0) {
    return <p>This country has no system of government a convention can adopt.</p>;
  }

  const electionTurn = convention.draftDeadlineTurn + electionDelayTurns;
  const primaryButton =
    "rounded border border-primary/40 bg-primary/10 px-3 py-1 text-body text-primary hover:bg-primary/20 disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <form
      className="space-y-3 rounded border border-card-border p-3"
      data-testid="regime-convention-draft-form"
      onSubmit={(e) => {
        e.preventDefault();
        setConfirming(true);
      }}
    >
      <p className="text-foreground/90">
        Submit a draft before turn {convention.draftDeadlineTurn} or the convention dissolves.
      </p>
      <label className="block space-y-1">
        <span className="font-medium text-foreground/90">New system of government</span>
        <select
          value={targetSystem}
          onChange={(e) => {
            setTargetSystem(e.target.value);
            setConfirming(false);
          }}
          disabled={busy}
          className="block w-full rounded border border-card-border bg-background px-2 py-1.5 text-body text-foreground"
          data-testid="regime-convention-target"
        >
          {options.targets.map((t) => {
            const label = governmentSystemLabel(t);
            return (
              <option key={t} value={t}>
                {label.charAt(0).toUpperCase() + label.slice(1)}
              </option>
            );
          })}
        </select>
      </label>
      <label className="block space-y-1">
        <span className="font-medium text-foreground/90">
          Reserved for the ruling party: {legacyReservation}% of the new legislature
        </span>
        <input
          type="range"
          min={0}
          max={options.legacyReservationMax}
          step={1}
          value={legacyReservation}
          onChange={(e) => {
            setLegacyReservation(Number(e.target.value));
            setConfirming(false);
          }}
          disabled={busy}
          className="block w-full accent-primary"
          data-testid="regime-convention-reservation"
        />
      </label>
      <fieldset className="space-y-1">
        <legend className="font-medium text-foreground/90">
          First election after the deadline
        </legend>
        <div className="flex flex-wrap gap-2">
          {options.electionDelays.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={electionDelayTurns === d}
              disabled={busy}
              onClick={() => {
                setElectionDelayTurns(d);
                setConfirming(false);
              }}
              className={`px-3 py-1 text-body disabled:opacity-40 ${pillClass(electionDelayTurns === d)}`}
              data-testid={`regime-convention-delay-${d}`}
            >
              {d} turns
            </button>
          ))}
        </div>
      </fieldset>
      <p>
        Ratification starts on turn {convention.draftDeadlineTurn}. The country converts and calls
        its snap election on turn {electionTurn}.
      </p>
      {confirming ? (
        <div className="space-y-2" data-testid="regime-convention-draft-confirm">
          <p className="text-foreground/90">These terms cannot be changed once submitted.</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onSubmit({ targetSystem, legacyReservation, electionDelayTurns })}
              className={primaryButton}
              data-testid="regime-convention-draft-submit"
            >
              {busy ? "Submitting" : "Submit draft"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(false)}
              className="rounded border border-card-border px-3 py-1 text-body text-foreground disabled:opacity-40"
            >
              Keep editing
            </button>
          </div>
        </div>
      ) : (
        <button
          type="submit"
          disabled={busy}
          className={primaryButton}
          data-testid="regime-convention-draft-review"
        >
          Review draft
        </button>
      )}
    </form>
  );
}

export function ScalarCard({
  label,
  value,
  band,
  history,
  projection,
  currentTurn: _currentTurn,
  color,
  testId,
}: ScalarCardProps) {
  const HIST_TURNS = 24;
  const recent = [...history].sort((a, b) => a.turn - b.turn).slice(-HIST_TURNS);

  // Series we plot: each recent history entry's `next` value, then the
  // projection values. Connect history → projection so the line is
  // continuous across the "now" tick.
  const histPts = recent.map((h) => h.next);
  const projPts = projection ?? [];

  const stroke = color === "emerald" ? "#10b981" : "#0ea5e9";
  const sparkW = 200;
  const sparkH = 48;
  const total = histPts.length + projPts.length;
  const hasSeries = total > 1;
  const xStep = hasSeries ? sparkW / (total - 1) : 0;
  const yFor = (v: number): number => sparkH - (v / 100) * sparkH;

  const histPath = histPts
    .map((v, i) => `${i === 0 ? "M" : "L"}${(i * xStep).toFixed(2)},${yFor(v).toFixed(2)}`)
    .join(" ");

  // Projection path starts at the last history point so the line is
  // continuous across the boundary.
  const projStartIdx = histPts.length - 1;
  const projPath = projPts.length
    ? `M${(projStartIdx * xStep).toFixed(2)},${yFor(histPts[histPts.length - 1] ?? value).toFixed(
        2
      )} ` +
      projPts
        .map((v, i) => `L${((projStartIdx + 1 + i) * xStep).toFixed(2)},${yFor(v).toFixed(2)}`)
        .join(" ")
    : "";

  const projTip = projPts.length ? projPts[projPts.length - 1] : null;
  const delta = projTip !== null ? projTip - value : null;
  const deltaLabel =
    delta === null
      ? null
      : delta > 0.1
        ? `↑ projected +${delta.toFixed(1)} over 48 turns`
        : delta < -0.1
          ? `↓ projected ${delta.toFixed(1)} over 48 turns`
          : `≈ projected flat over 48 turns`;

  const valueLabel = value.toFixed(1);
  const nowTickX = (projStartIdx * xStep).toFixed(2);

  return (
    <div data-testid={testId}>
      <dt className="text-body-sm text-muted">{label}</dt>
      <dd className="text-heading font-bold tabular-nums text-foreground">{valueLabel}</dd>
      <dd className="text-body-sm text-muted">band: {band}</dd>
      {hasSeries && (
        <svg
          viewBox={`0 0 ${sparkW} ${sparkH}`}
          className="mt-2 h-12 w-full"
          aria-label={`${label} history and projection`}
          data-testid={`${testId}-spark`}
        >
          {/* Background bands for quick visual reference */}
          <rect
            x="0"
            y={yFor(60)}
            width={sparkW}
            height={sparkH - yFor(60)}
            fill="currentColor"
            opacity="0.04"
          />
          {/* History (solid) */}
          {histPath && <path d={histPath} stroke={stroke} strokeWidth="1.5" fill="none" />}
          {/* Projection (dashed) */}
          {projPath && (
            <path
              d={projPath}
              stroke={stroke}
              strokeWidth="1.5"
              fill="none"
              strokeDasharray="3 2"
              opacity="0.7"
            />
          )}
          {/* "Now" tick */}
          {projPts.length > 0 && (
            <line
              x1={nowTickX}
              y1="0"
              x2={nowTickX}
              y2={sparkH}
              stroke="currentColor"
              strokeWidth="0.5"
              opacity="0.3"
              strokeDasharray="2 2"
            />
          )}
        </svg>
      )}
      <dd className="mt-3">
        <RegimeChangeHistory entries={history} />
      </dd>
      {deltaLabel && (
        <dd className="mt-1 text-body-sm text-muted" data-testid={`${testId}-projection-label`}>
          {deltaLabel}
        </dd>
      )}
    </div>
  );
}
