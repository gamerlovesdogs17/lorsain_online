"use client";

/**
 * Leader-only diagnostic tab, fed by the gated /regime/leader route. A 403
 * renders an empty state; the public Regime Stability panel is the
 * non-leader fallback.
 */
import { apiErrorText } from "@/lib/errors/catalog";
import { useCallback, useEffect, useState } from "react";
import { RegimeChangeHistory } from "./RegimeChangeHistory";
import { ConventionStatus, ConventionDraftForm, ScalarCard } from "./regimeHealthParts";
import { governmentSystemLabel } from "@/lib/military/peaceTerm";
import { pillClass } from "@/components/ui/selectedState";

interface Scalars {
  popularLegitimacy: number;
  popularBand: string;
  partyConfidence: number;
  confidenceBand: string;
}

interface ActiveDecision {
  id: string;
  kind: string;
  offeredAtTurn: number;
  expiresAtTurn: number;
  payload: Record<string, unknown>;
  options: { id: string; label: string; description: string }[];
}

export interface ConventionState {
  phase: "announced" | "draft" | "ratification";
  announcedAtTurn: number;
  draftDeadlineTurn: number;
  targetSystem?: string;
  legacyReservation: number;
  electionDelayTurns: number;
}

export interface ConventionDraftOptions {
  /** Government types this country's convention may adopt. */
  targets: string[];
  electionDelays: number[];
  legacyReservationMax: number;
  defaults: { legacyReservation: number; electionDelayTurns: number };
}

export interface ConventionDraft {
  targetSystem: string;
  legacyReservation: number;
  electionDelayTurns: number;
}

interface Transition {
  turn: number;
  from: string;
  to: string;
  reason: string;
  at: string;
}

export interface ScalarHistoryEntry {
  turn: number;
  previous: number;
  next: number;
  delta: number;
  reason: string;
}

interface BannedParty {
  sequentialId: number;
  name: string;
  abbreviation?: string;
  /** Turn this party's own legalize cooldown ends, when it is still running. */
  legalizeCooldownUntil?: number;
}

interface LeaderRegimeData {
  countryId: string;
  currentTurn: number;
  governmentType: string;
  scalars: Scalars;
  history: {
    popularLegitimacy: ScalarHistoryEntry[];
    partyConfidence: ScalarHistoryEntry[];
  };
  projection: { popularLegitimacy: number[]; partyConfidence: number[] } | null;
  stage: string;
  dwellCounters: {
    stage1: number;
    stage2: { sustained: number; cumulativeIn168: number };
    stage3: number;
    stage4: number;
  };
  activeDecision: ActiveDecision | null;
  convention: ConventionState | null;
  conventionInProgress: boolean;
  conventionDraftOptions?: ConventionDraftOptions;
  transitionHistory: Transition[];
  reformAvailability: Record<string, { available: boolean; cooldownUntil?: number; note?: string }>;
  bannedParties: BannedParty[];
  pendingReformDiscount: { turn: number; multiplier: number } | null;
}

interface Props {
  countryCode: string;
}

const STAGE_LABEL: Record<string, string> = {
  stable: "Stable",
  discontent: "Discontent",
  crisis: "Crisis",
  internalChallenge: "Internal challenge",
  collapse: "Collapse",
};

interface StageVisual {
  /** Banner + accent border colors. */
  borderClass: string;
  bgClass: string;
  textClass: string;
  /** Short blurb shown under the banner title. */
  blurb: string;
}

const STAGE_VISUALS: Record<string, StageVisual> = {
  stable: {
    borderClass: "border-emerald-500/40",
    bgClass: "bg-emerald-500/5",
    textClass: "text-emerald-700 dark:text-emerald-400",
    blurb:
      "No active threat. Popular legitimacy is healthy and the party is steady. Leadership has room to spend political capital on reforms.",
  },
  discontent: {
    borderClass: "border-amber-500/40",
    bgClass: "bg-amber-500/5",
    textClass: "text-amber-700 dark:text-amber-400",
    blurb:
      "Public discontent has been building for at least 12 turns. The Stage-1 decision is available — Acknowledge, Crack down, or Ignore — each with different costs and recovery paths.",
  },
  crisis: {
    borderClass: "border-orange-500/40",
    bgClass: "bg-orange-500/5",
    textClass: "text-orange-700 dark:text-orange-400",
    blurb:
      "Regime crisis. Popular legitimacy has been at or below 35 for 36+ sustained turns or 48 cumulative turns in a 168-turn window. The Stage-2 decision (Open dialogue / Selective concession / Martial law) is available; ignoring it accelerates the Stage-3 trip.",
  },
  internalChallenge: {
    borderClass: "border-rose-500/40",
    bgClass: "bg-rose-500/5",
    textClass: "text-rose-700 dark:text-rose-400",
    blurb:
      "Intra-party confidence has collapsed below 15. A faction has already defected and spawned an approved opposition party. The Stage-3 decision — Negotiate / Purge / Concede leadership / Ignore — is the last off-ramp before Stage 4.",
  },
  collapse: {
    borderClass: "border-rose-700/60",
    bgClass: "bg-rose-700/10",
    textClass: "text-rose-700 dark:text-rose-400",
    blurb:
      "Regime in collapse. Stage 4 fires when popular legitimacy stays below 15 for 72 turns. Only the Stage-4 decision remains — Resist (delay + heavy cost) or Accept peacefully (controlled transition). The voluntary convention path is no longer available.",
  },
};

const REFORM_LABEL: Record<string, string> = {
  legalizeParty: "Legalize a banned party",
  reduceVoteMultipliers: "Reduce vote multipliers",
  holdHonestByElection: "Hold an honest by-election",
  anticorruptionPurge: "Anti-corruption purge",
  constitutionalAmendment: "Constitutional amendment (one-time)",
};

const DECISION_LABEL: Record<string, string> = {
  "stage1.addressDiscontent": "Address public discontent",
  "stage2.respondToUnrest": "Respond to public discontent",
  "stage3.respondToFactionSplit": "Respond to faction split",
  "stage4.faceCollapse": "Face the collapse",
  "convention.draft": "Submit convention draft",
};

/**
 * Costs / gains / cooldowns for the expandable reform-action panels.
 * Mirrors the constants in `src/lib/onePartyState/reformActions.ts`.
 */
interface ReformMeta {
  description: string;
  intraCost: number; // negative = drains intra-party confidence
  popularGain: number;
  boostPerTurn?: number;
  boostDurationTurns?: number;
  cooldownTurns: number | "one-time";
  notes?: string;
}

const REFORM_META: Record<string, ReformMeta> = {
  legalizeParty: {
    description:
      "Flips a chosen banned party to approved. Intra-party hardliners read this as a major concession; the public sees a real opening. Each banned party has its own cooldown.",
    intraCost: -6,
    popularGain: 8,
    boostPerTurn: 0.2,
    boostDurationTurns: 120,
    cooldownTurns: 168,
  },
  reduceVoteMultipliers: {
    description:
      "Dials the ruling-party vote-weight multiplier one rung down the ladder (3.0 → 2.0 → 1.5 → 1.0). Grays out at the 1.0 floor — fully equal weighting.",
    intraCost: -4,
    popularGain: 4,
    boostPerTurn: 0.15,
    boostDurationTurns: 96,
    cooldownTurns: 240,
  },
  holdHonestByElection: {
    description:
      "Sets a one-shot flag: the next election in this country uses uniform 1.0× multipliers across every regime status. Consumed by the election engine, not stored long-term.",
    intraCost: -3,
    popularGain: 5,
    cooldownTurns: 96,
  },
  anticorruptionPurge: {
    description:
      "A minor purge tagged 'anticorruption' — the popular driver carves it out of the usual repression penalty, so it's net-positive popular legitimacy. Still costs intra-party confidence through the purge itself.",
    intraCost: -2,
    popularGain: 3,
    cooldownTurns: 72,
    notes: "Minor purge event with kind=anticorruption (no popular cost from the purge itself).",
  },
  constitutionalAmendment: {
    description:
      "Major one-time reform. Permanently caps leader-renewal bumps at +2 instead of +5 — the regime gives up some of its self-renewal lever in exchange for a large legitimacy bump. Cannot be undone.",
    intraCost: -8,
    popularGain: 12,
    boostPerTurn: 0.3,
    boostDurationTurns: 240,
    cooldownTurns: "one-time",
    notes: "Future leader renewals grant +2 intra-party confidence instead of +5.",
  },
};

function fmtCost(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

export function RegimeHealthTab({ countryCode }: Props) {
  const [data, setData] = useState<LeaderRegimeData | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "forbidden" | "error">("loading");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [expandedAction, setExpandedAction] = useState<string | null>(null);
  /** Picker state for decision options that need a bannedPartyId payload. */
  const [selectedBannedParty, setSelectedBannedParty] = useState<number | "">("");
  /** Banned party picked for the legalize reform. */
  const [legalizePartyId, setLegalizePartyId] = useState<number | "">("");

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/country/${countryCode}/regime/leader`);
      if (res.status === 403) {
        setStatus("forbidden");
        return;
      }
      if (!res.ok) {
        setStatus("error");
        return;
      }
      const body = (await res.json()) as LeaderRegimeData;
      setData(body);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [countryCode]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function resolveDecision(
    optionId: string,
    payload?: Record<string, unknown>
  ): Promise<void> {
    if (!data?.activeDecision) return;
    setBusy(`decision:${optionId}`);
    setErr(null);
    try {
      const res = await fetch(
        `/api/country/${countryCode}/regime/decision/${data.activeDecision.id}/resolve`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ optionId, payload }),
        }
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(apiErrorText(body, `Submission failed (${res.status})`));
      } else {
        await refresh();
      }
    } finally {
      setBusy(null);
    }
  }

  /** Resolves true when the reform went through. */
  async function triggerReform(action: string, body?: Record<string, unknown>): Promise<boolean> {
    setBusy(`reform:${action}`);
    setErr(null);
    try {
      const res = await fetch(`/api/country/${countryCode}/reform/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(apiErrorText(errBody, `Reform action failed (${res.status})`));
        return false;
      }
      await refresh();
      return true;
    } finally {
      setBusy(null);
    }
  }

  async function announceConvention(): Promise<void> {
    setBusy("convention:announce");
    setErr(null);
    try {
      const res = await fetch(`/api/country/${countryCode}/convention/announce`, {
        method: "POST",
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(apiErrorText(errBody, `Announce failed (${res.status})`));
      } else {
        await refresh();
      }
    } finally {
      setBusy(null);
    }
  }

  async function submitConventionDraft(draft: ConventionDraft): Promise<void> {
    setBusy("convention:draft");
    setErr(null);
    try {
      const res = await fetch(`/api/country/${countryCode}/convention/draft`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(apiErrorText(errBody, `Draft submission failed (${res.status})`));
      } else {
        await refresh();
      }
    } finally {
      setBusy(null);
    }
  }

  if (status === "loading") {
    return (
      <div
        className="rounded-lg border border-card-border bg-card p-4"
        data-testid="regime-health-loading"
      >
        <p className="text-body text-muted">Loading regime diagnostics…</p>
      </div>
    );
  }
  if (status === "forbidden") {
    return (
      <div
        className="rounded-lg border border-card-border bg-card p-4"
        data-testid="regime-health-forbidden"
      >
        <p className="text-body text-muted">
          Regime diagnostics are visible only to the sitting head of government. The public Regime
          Stability panel on the country overview is the public view.
        </p>
      </div>
    );
  }
  if (status === "error" || !data) {
    return (
      <div
        className="rounded-lg border border-card-border bg-card p-4"
        data-testid="regime-health-error"
      >
        <p className="text-body text-error">Failed to load regime diagnostics.</p>
      </div>
    );
  }
  if (data.governmentType !== "onePartyState") {
    return (
      <div
        className="rounded-lg border border-card-border bg-card p-4"
        data-testid="regime-health-na"
      >
        <p className="text-body text-muted">
          This country is no longer a one-party state. Regime mechanics no longer apply.
        </p>
      </div>
    );
  }

  const stageVisual = STAGE_VISUALS[data.stage] ?? STAGE_VISUALS.stable;

  return (
    <div className="space-y-4" data-testid="regime-health-tab">
      {err && (
        <div
          className="rounded border border-error/40 bg-error/5 p-3 text-body text-error"
          data-testid="regime-health-error-banner"
        >
          {err}
        </div>
      )}

      {/* Stage banner — color-coded severity + explanation */}
      <section
        className={`rounded-lg border ${stageVisual.borderClass} ${stageVisual.bgClass} p-4`}
        data-testid="regime-stage-banner"
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 className={`text-heading font-bold ${stageVisual.textClass}`}>
            Stage: {STAGE_LABEL[data.stage] ?? data.stage}
          </h2>
          <span className="text-body-sm text-muted">
            Dwell s1={data.dwellCounters.stage1}, s2={data.dwellCounters.stage2.sustained}, s3=
            {data.dwellCounters.stage3}, s4={data.dwellCounters.stage4}
          </span>
        </div>
        <p className="mt-1 text-body-sm text-foreground/80">{stageVisual.blurb}</p>
      </section>

      {/* Scalars + history + projection */}
      <section
        className={`rounded-lg border ${stageVisual.borderClass} bg-card p-4`}
        data-testid="regime-scalars"
      >
        <h3 className="text-body-lg font-semibold text-foreground">Scalars (raw, leader-only)</h3>
        <dl className="mt-2 grid gap-4 sm:grid-cols-2">
          <ScalarCard
            label="Popular legitimacy"
            value={data.scalars.popularLegitimacy}
            band={data.scalars.popularBand}
            history={data.history.popularLegitimacy}
            projection={data.projection?.popularLegitimacy ?? null}
            currentTurn={data.currentTurn}
            color="emerald"
            testId="regime-popular"
          />
          <ScalarCard
            label="Intra-party confidence"
            value={data.scalars.partyConfidence}
            band={data.scalars.confidenceBand}
            history={data.history.partyConfidence}
            projection={data.projection?.partyConfidence ?? null}
            currentTurn={data.currentTurn}
            color="sky"
            testId="regime-confidence"
          />
        </dl>
        {data.projection && (
          <p className="mt-2 text-body-sm text-muted">
            Solid line: last {Math.min(data.history.popularLegitimacy.length, 24)} turns of history.
            Dashed line: 48-turn projection from current economy + decaying boost modifiers (no
            future shocks).
          </p>
        )}
      </section>

      {/* Active decision */}
      {data.activeDecision && (
        <section
          className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-4"
          data-testid="regime-active-decision"
        >
          <div className="mb-2 flex items-start justify-between gap-3">
            <h3 className="text-body-lg font-semibold text-foreground">
              {DECISION_LABEL[data.activeDecision.kind] ?? data.activeDecision.kind}
            </h3>
            <span className="text-body-sm text-muted">
              expires turn {data.activeDecision.expiresAtTurn}
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {data.activeDecision.options.map((o) => {
              if (o.id === "selectiveConcession") {
                const hasBanned = data.bannedParties.length > 0;
                const disabled = busy !== null || !hasBanned || selectedBannedParty === "";
                return (
                  <div
                    key={o.id}
                    className="rounded border border-card-border bg-card p-3 text-body"
                    data-testid={`regime-option-${o.id}`}
                  >
                    <div className="font-medium text-foreground">{o.label}</div>
                    <div className="mt-1 text-body-sm text-muted">{o.description}</div>
                    {hasBanned ? (
                      <div className="mt-2 flex items-center gap-2">
                        <select
                          value={selectedBannedParty}
                          onChange={(e) =>
                            setSelectedBannedParty(
                              e.target.value === "" ? "" : Number(e.target.value)
                            )
                          }
                          className="flex-1 rounded border border-card-border bg-background px-2 py-1 text-body-sm"
                          data-testid="regime-selective-concession-picker"
                        >
                          <option value="">Pick a banned party…</option>
                          {data.bannedParties.map((p) => (
                            <option key={p.sequentialId} value={p.sequentialId}>
                              {p.name}
                              {p.abbreviation ? ` (${p.abbreviation})` : ""}
                            </option>
                          ))}
                        </select>
                        <button
                          disabled={disabled}
                          onClick={() =>
                            void resolveDecision(o.id, {
                              ...data.activeDecision?.payload,
                              bannedPartyId: Number(selectedBannedParty),
                            })
                          }
                          className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-body-sm text-amber-700 dark:text-amber-400 hover:bg-amber-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
                          data-testid="regime-selective-concession-confirm"
                        >
                          Legalize
                        </button>
                      </div>
                    ) : (
                      <p
                        className="mt-2 text-body-sm italic text-muted"
                        data-testid="regime-selective-concession-empty"
                      >
                        No banned parties to legalize — option unavailable.
                      </p>
                    )}
                  </div>
                );
              }
              return (
                <button
                  key={o.id}
                  disabled={busy !== null}
                  onClick={() => void resolveDecision(o.id, data.activeDecision?.payload)}
                  className="rounded border border-card-border bg-card p-3 text-left text-body hover:bg-card/80 disabled:opacity-50"
                  data-testid={`regime-option-${o.id}`}
                >
                  <div className="font-medium text-foreground">{o.label}</div>
                  <div className="mt-1 text-body-sm text-muted">{o.description}</div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Reform actions */}
      <section
        className="rounded-lg border border-card-border bg-card p-4"
        data-testid="regime-reform-actions"
      >
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="text-body-lg font-semibold text-foreground">Liberalization reforms</h3>
          {data.pendingReformDiscount && data.pendingReformDiscount.turn === data.currentTurn && (
            <span
              className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-body-sm text-emerald-700 dark:text-emerald-400"
              data-testid="regime-discount-flag"
            >
              Half-cost discount available this turn
            </span>
          )}
        </div>
        <div className="space-y-1">
          {Object.keys(REFORM_LABEL).map((action) => {
            const avail = data.reformAvailability[action];
            const onCooldown = avail && !avail.available && avail.cooldownUntil !== undefined;
            const isPerParty = action === "legalizeParty";
            const isExpanded = expandedAction === action;
            const meta = REFORM_META[action];
            const legalizeTarget = isPerParty
              ? data.bannedParties.find((p) => p.sequentialId === legalizePartyId)
              : undefined;
            const perPartyReady =
              !isPerParty ||
              (legalizeTarget !== undefined && legalizeTarget.legalizeCooldownUntil === undefined);
            return (
              <div key={action} className="rounded border border-card-border/60 bg-background/30">
                <div className="flex items-center justify-between gap-3 p-2">
                  <button
                    type="button"
                    onClick={() => setExpandedAction(isExpanded ? null : action)}
                    className="flex flex-1 items-center gap-2 text-left text-body text-foreground hover:text-primary"
                    aria-expanded={isExpanded}
                    data-testid={`regime-reform-toggle-${action}`}
                  >
                    <span
                      className={`inline-block w-3 text-muted transition-transform ${isExpanded ? "rotate-90" : ""}`}
                      aria-hidden
                    >
                      ▸
                    </span>
                    <span>{REFORM_LABEL[action]}</span>
                  </button>
                  <div className="flex items-center gap-2">
                    {onCooldown && (
                      <span
                        className="text-body-sm text-muted"
                        data-testid={`regime-reform-cooldown-${action}`}
                      >
                        cooldown until turn {avail.cooldownUntil}
                      </span>
                    )}
                    {avail?.note && !meta && (
                      <span className="text-body-sm text-muted">{avail.note}</span>
                    )}
                    <button
                      disabled={!avail?.available || busy !== null || !perPartyReady}
                      onClick={() => {
                        if (isPerParty) {
                          if (!legalizeTarget) return;
                          void triggerReform(action, {
                            partyId: legalizeTarget.sequentialId,
                          }).then((ok) => {
                            if (ok) setLegalizePartyId("");
                          });
                        } else {
                          void triggerReform(action);
                        }
                      }}
                      className="rounded border border-card-border bg-card px-3 py-1 text-body-sm hover:bg-card/80 disabled:opacity-40 disabled:cursor-not-allowed"
                      data-testid={`regime-reform-${action}`}
                    >
                      Trigger
                    </button>
                  </div>
                </div>
                {isPerParty && (
                  <div className="px-2 pb-2 text-body-sm">
                    {data.bannedParties.length > 0 ? (
                      <label className="flex flex-wrap items-center gap-2">
                        <span className="text-muted">Party to legalize</span>
                        <select
                          value={legalizePartyId}
                          onChange={(e) =>
                            setLegalizePartyId(e.target.value === "" ? "" : Number(e.target.value))
                          }
                          disabled={busy !== null}
                          className="min-w-0 flex-1 rounded border border-card-border bg-background px-2 py-1 text-body text-foreground"
                          data-testid="regime-legalize-party-picker"
                        >
                          <option value="">Pick a banned party…</option>
                          {data.bannedParties.map((p) => (
                            <option
                              key={p.sequentialId}
                              value={p.sequentialId}
                              disabled={p.legalizeCooldownUntil !== undefined}
                            >
                              {p.name}
                              {p.abbreviation ? ` (${p.abbreviation})` : ""}
                              {p.legalizeCooldownUntil !== undefined
                                ? `, cooldown until turn ${p.legalizeCooldownUntil}`
                                : ""}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <p className="text-muted">No party is banned right now.</p>
                    )}
                  </div>
                )}
                {isExpanded && meta && (
                  <div
                    className="border-t border-card-border/40 bg-card/40 p-3 text-body-sm"
                    data-testid={`regime-reform-detail-${action}`}
                  >
                    <p className="text-foreground/90">{meta.description}</p>
                    <dl className="mt-3 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">Intra-party cost</dt>
                        <dd className="tabular-nums text-foreground">{fmtCost(meta.intraCost)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">Popular gain</dt>
                        <dd className="tabular-nums text-foreground">
                          {fmtCost(meta.popularGain)}
                        </dd>
                      </div>
                      {meta.boostPerTurn !== undefined && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted">Popular boost</dt>
                          <dd className="tabular-nums text-foreground">
                            +{meta.boostPerTurn}/turn × {meta.boostDurationTurns} turns
                          </dd>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted">Cooldown</dt>
                        <dd className="tabular-nums text-foreground">
                          {meta.cooldownTurns === "one-time"
                            ? "one-time use"
                            : `${meta.cooldownTurns} turns${isPerParty ? " per party" : ""}`}
                        </dd>
                      </div>
                    </dl>
                    {data.pendingReformDiscount &&
                      data.pendingReformDiscount.turn === data.currentTurn && (
                        <p className="mt-2 text-emerald-700 dark:text-emerald-400">
                          Half-cost discount active: intra-party cost is{" "}
                          {Math.round(meta.intraCost * data.pendingReformDiscount.multiplier)} this
                          turn.
                        </p>
                      )}
                    {meta.notes && <p className="mt-2 text-muted">{meta.notes}</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Convention */}
      <section
        className="rounded-lg border border-card-border bg-card p-4"
        data-testid="regime-convention"
      >
        <h3 className="text-body-lg font-semibold text-foreground">Constitutional convention</h3>
        {!data.convention ? (
          <div className="mt-2 space-y-3 text-body-sm text-muted">
            <p>
              No convention in progress. A convention is the voluntary way out of the one-party
              state: you set the terms of the transition yourself instead of waiting for Stage 4 to
              force a collapse on worse terms.
            </p>
            <div>
              <p className="font-medium text-foreground/90">How it works</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5">
                <li>
                  <strong className="text-foreground">Announce.</strong> Popular legitimacy +15,
                  intra-party confidence -10. The regime cannot collapse while the convention sits,
                  and you have 48 turns to submit a draft.
                </li>
                <li>
                  <strong className="text-foreground">Draft.</strong> Choose the new system of
                  government
                  {data.conventionDraftOptions && data.conventionDraftOptions.targets.length > 0
                    ? ` (${data.conventionDraftOptions.targets.map(governmentSystemLabel).join(" or ")})`
                    : ""}
                  , the share of the new legislature reserved for the ruling party (0 to{" "}
                  {data.conventionDraftOptions?.legacyReservationMax ?? 35}%), and how many turns
                  after the draft deadline the first election is held (
                  {(data.conventionDraftOptions?.electionDelays ?? [12, 24, 48]).join(", ")}).
                </li>
                <li>
                  <strong className="text-foreground">Ratify.</strong> Ratification starts at the
                  draft deadline. When the election delay runs out, the country converts: the ruling
                  party loses its vote weighting, every party&apos;s approved or banned status is
                  cleared, and a snap election is held.
                </li>
              </ol>
            </div>
            <p>
              A convention with no draft by the deadline dissolves. It cannot be announced during
              Stage 4 (collapse); only the Stage 4 decision is left then.
            </p>
            {data.conventionDraftOptions && (
              <p className="text-foreground/70">
                Defaults: <strong>{data.conventionDraftOptions.defaults.legacyReservation}%</strong>{" "}
                reserved, first election{" "}
                <strong>{data.conventionDraftOptions.defaults.electionDelayTurns} turns</strong>{" "}
                after the deadline. Both can be changed in the draft.
              </p>
            )}
            <button
              disabled={busy !== null || data.stage === "collapse"}
              onClick={() => void announceConvention()}
              className="rounded border border-primary/40 bg-primary/10 px-3 py-1 text-body text-primary hover:bg-primary/20 disabled:opacity-40 disabled:cursor-not-allowed"
              data-testid="regime-convention-announce"
            >
              Announce constitutional convention
            </button>
            {data.stage === "collapse" && (
              <p className="text-rose-600 dark:text-rose-400">
                Disabled: the regime is in Stage 4 (collapse). Resolve the Stage 4 decision instead.
              </p>
            )}
          </div>
        ) : (
          <ConventionStatus
            convention={data.convention}
            options={data.conventionDraftOptions ?? null}
            busy={busy !== null}
            onSubmitDraft={submitConventionDraft}
          />
        )}
      </section>

      {/* Recent transitions */}
      {data.transitionHistory.length > 0 && (
        <section
          className="rounded-lg border border-card-border bg-card p-4"
          data-testid="regime-transitions"
        >
          <h3 className="text-body-lg font-semibold text-foreground">Recent stage transitions</h3>
          <ul className="mt-2 space-y-1 text-body-sm text-muted">
            {data.transitionHistory.map((t, i) => (
              <li key={`${t.turn}-${i}`}>
                <span className="font-medium text-foreground">Turn {t.turn}:</span>{" "}
                {STAGE_LABEL[t.from] ?? t.from} → {STAGE_LABEL[t.to] ?? t.to} — {t.reason}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
