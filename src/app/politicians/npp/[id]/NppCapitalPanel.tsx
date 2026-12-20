"use client";

import { useEffect, useState } from "react";
import { apiErrorText } from "@/lib/errors/catalog";
import { useRouter } from "next/navigation";
import { formatLorsain, formatLorsainCompact } from "@/lib/currency/lorsainCurrency";

type ActionType =
  | "request_endorsement"
  | "private_meeting"
  | "boost_favorability"
  | "reduce_favorability"
  | "boost_influence"
  | "reduce_influence";

interface ActionEntry {
  type: ActionType;
  label: string;
  description: string;
  actionCost: number;
  fundCost: number;
  minRelationship: number | null;
  effectBlurb: string;
  enabled: boolean;
  meetsActions: boolean;
  meetsFunds: boolean;
  meetsRelationship: boolean;
  availabilityNote: string | null;
}

interface CandidacyOption {
  id: string;
  label: string;
  electionLabel: string;
  endorsementLikelihood: "likely_accept" | "likely_decline";
  canRequest: boolean;
}

type CommitmentKind =
  | "meeting_followup"
  | "policy_consultation"
  | "campaign_support"
  | "constituency_service"
  | "leadership_support"
  | "legislative_support"
  | "party_organizing"
  | "constituency_activity";

interface CommitmentEntry {
  id: string;
  kind: CommitmentKind;
  terms: string;
  initiatedBy?: "player" | "npp";
  status: "offered" | "accepted" | "refused" | "fulfilled" | "breached" | "withdrawn";
  offeredTurn: number;
  dueTurn: number;
}

const COMMITMENT_STATUS_LABELS: Record<CommitmentEntry["status"], string> = {
  offered: "Awaiting reply",
  accepted: "In force",
  refused: "Declined",
  fulfilled: "Fulfilled",
  breached: "Breached",
  withdrawn: "Withdrawn",
};

const COMMITMENT_LABELS: Record<CommitmentKind, string> = {
  meeting_followup: "Meeting follow-up",
  policy_consultation: "Policy consultation",
  campaign_support: "Campaign support",
  constituency_service: "Constituency service",
  leadership_support: "Leadership support",
  legislative_support: "Legislative support",
  party_organizing: "Party organizing",
  constituency_activity: "Constituency activity",
};

interface PanelState {
  balance: { current: number; funds: number };
  homeCurrency: string;
  currencySymbol: string;
  relationship: { score: number };
  interpersonal?: {
    politicalAgreement: { agreement: number | null; observedShare: number };
    trust?: number | null;
    affinity?: number | null;
    recentInteractions: { receiptId: string; turn: number; action: string; summary: string }[];
    commitments?: CommitmentEntry[];
  };
  isRetired: boolean;
  actions: ActionEntry[];
  pickerOptions: {
    candidacies: CandidacyOption[];
  };
}

function relationshipBadge(score: number) {
  if (score > 60)
    return {
      label: "Ally",
      className:
        "!border-[var(--lr-positive)]/50 !bg-[var(--lr-positive)]/10 !text-[var(--lr-positive)]",
    };
  if (score > 20) {
    return {
      label: "Friendly",
      className:
        "!border-[var(--lr-accent-border)]/60 !bg-[var(--lr-accent)]/15 !text-[var(--lr-ink)]",
    };
  }
  if (score > -20) return { label: "Cordial", className: "" };
  if (score > -50)
    return {
      label: "Cool",
      className:
        "!border-[var(--lr-warning)]/50 !bg-[var(--lr-warning)]/10 !text-[var(--lr-warning)]",
    };
  return {
    label: "Hostile",
    className:
      "!border-[var(--lr-negative)]/50 !bg-[var(--lr-negative)]/10 !text-[var(--lr-negative)]",
  };
}

function endorsementLikelihoodChip(likelihood: CandidacyOption["endorsementLikelihood"]) {
  if (likelihood === "likely_accept") {
    return {
      label: "Likely to accept",
      className:
        "!border-[var(--lr-positive)]/50 !bg-[var(--lr-positive)]/10 !text-[var(--lr-positive)]",
    };
  }
  return {
    label: "Likely to decline",
    className:
      "!border-[var(--lr-warning)]/50 !bg-[var(--lr-warning)]/10 !text-[var(--lr-warning)]",
  };
}

export function NppCapitalPanel({ nppId, nppName }: { nppId: string; nppName: string }) {
  const router = useRouter();
  const [state, setState] = useState<PanelState | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [pickerOpen, setPickerOpen] = useState<ActionType | null>(null);
  const [selectedCandidacyId, setSelectedCandidacyId] = useState<string>("");
  const [commitmentKind, setCommitmentKind] = useState<CommitmentKind>("meeting_followup");
  const [commitmentTerms, setCommitmentTerms] = useState("");
  const [commitmentBusy, setCommitmentBusy] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      const res = await fetch(`/api/npps/${nppId}/direct-action`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as PanelState;
        setState(data);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nppId]);

  function openPicker(action: ActionEntry) {
    if (!state || !action.enabled) return;
    setMessage(null);
    if (action.type === "request_endorsement") {
      if (state.pickerOptions.candidacies.length === 0) {
        setMessage({
          tone: "err",
          text: "You have no active candidacies for the NPP to endorse.",
        });
        return;
      }
      setSelectedCandidacyId(state.pickerOptions.candidacies[0].id);
      setPickerOpen("request_endorsement");
      return;
    }
    void commit(action.type);
  }

  function closePicker() {
    setPickerOpen(null);
  }

  async function commit(actionType: ActionType, extra: Record<string, string> = {}) {
    if (!state) return;
    setSubmitting(actionType);
    setMessage(null);
    try {
      const res = await fetch(`/api/npps/${nppId}/direct-action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: actionType, ...extra }),
      });
      const data = (await res.json()) as
        | {
            success: true;
            effect: string;
            relationship: { before: number; after: number; delta: number };
            actions: { current: number; spent: number };
            funds: { current: number; spent: number };
            currencySymbol: string;
            homeCurrency: string;
          }
        | { error: string };
      if (!res.ok || "error" in data) {
        setMessage({
          tone: "err",
          text: apiErrorText(data, "Action rejected."),
        });
      } else {
        const spentFunds =
          data.homeCurrency === "TRN"
            ? formatLorsain(data.funds.spent)
            : `${data.currencySymbol}${data.funds.spent.toLocaleString("en-US")}`;
        setMessage({
          tone: "ok",
          text: `${data.effect} (${data.actions.spent} actions, ${spentFunds} spent | relationship ${
            data.relationship.delta >= 0 ? "+" : ""
          }${data.relationship.delta})`,
        });
        setPickerOpen(null);
        window.dispatchEvent(new Event("lorsain:nav-refresh"));
        router.refresh();
        await refresh();
      }
    } finally {
      setSubmitting(null);
    }
  }

  function confirmEndorsement() {
    if (!selectedCandidacyId || !selectedCandidacy?.canRequest) return;
    void commit("request_endorsement", { candidacyId: selectedCandidacyId });
  }

  async function commitmentAction(
    busyKey: string,
    payload: Record<string, unknown>,
    successText: (data: Record<string, unknown>) => string
  ) {
    setCommitmentBusy(busyKey);
    setMessage(null);
    try {
      const res = await fetch(`/api/npps/${nppId}/direct-action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok || "error" in data) {
        setMessage({ tone: "err", text: apiErrorText(data, "Commitment action rejected.") });
      } else {
        setMessage({ tone: "ok", text: successText(data) });
        if (payload.action === "offer_commitment") setCommitmentTerms("");
        window.dispatchEvent(new Event("lorsain:nav-refresh"));
        router.refresh();
        await refresh();
      }
    } finally {
      setCommitmentBusy(null);
    }
  }

  function offerCommitment() {
    const terms = commitmentTerms.trim();
    if (!terms) {
      setMessage({ tone: "err", text: "Enter the terms of the commitment." });
      return;
    }
    void commitmentAction(
      "offer",
      { action: "offer_commitment", kind: commitmentKind, terms },
      (data) =>
        data.decision === "accepted"
          ? "The politician accepted the commitment."
          : "The politician refused the commitment."
    );
  }

  function respondCommitment(commitmentId: string, accept: boolean) {
    void commitmentAction(
      `${accept ? "accept" : "decline"}:${commitmentId}`,
      { action: "respond_commitment", commitmentId, accept },
      () => (accept ? "Commitment accepted." : "Commitment declined.")
    );
  }

  function withdrawCommitment(commitmentId: string) {
    void commitmentAction(
      `withdraw:${commitmentId}`,
      { action: "withdraw_commitment", commitmentId },
      () => "Commitment withdrawn."
    );
  }

  function reviewCommitments() {
    void commitmentAction("review", { action: "resolve_commitments" }, (data) => {
      const outcomes = Array.isArray(data.outcomes) ? data.outcomes.length : 0;
      if (data.proactiveOffer) return "The politician proposed a new commitment.";
      return outcomes > 0
        ? `${outcomes} commitment${outcomes === 1 ? "" : "s"} resolved.`
        : "No commitments are due for resolution.";
    });
  }

  if (loading || !state) {
    return (
      <div className="lr-card lr-card-pad text-sm text-[var(--lr-muted)]">
        Loading direct interaction...
      </div>
    );
  }

  const isLorsain = state.homeCurrency === "TRN";
  const displayFunds = (amount: number) =>
    isLorsain ? formatLorsain(amount) : `${state.currencySymbol}${amount.toLocaleString("en-US")}`;
  const displayCompactFunds = (amount: number) =>
    isLorsain
      ? formatLorsainCompact(amount)
      : `${state.currencySymbol}${amount.toLocaleString("en-US")}`;

  const badge = relationshipBadge(state.relationship.score);
  const selectedCandidacy =
    pickerOpen === "request_endorsement"
      ? (state.pickerOptions.candidacies.find((c) => c.id === selectedCandidacyId) ?? null)
      : null;
  const selectedCandidacyChip = selectedCandidacy
    ? endorsementLikelihoodChip(selectedCandidacy.endorsementLikelihood)
    : null;

  return (
    <section className="lr-card lr-card-pad space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="lr-eyebrow">Player action</p>
          <h2 className="lr-section-title mt-1">Direct interaction | {nppName}</h2>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
            <div>
              <span className="lr-label">Relationship</span>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-2xl font-semibold tabular-nums text-[var(--lr-ink)]">
                  {state.relationship.score > 0 ? "+" : ""}
                  {state.relationship.score}
                </span>
                <span className={`lr-pill uppercase tracking-wider ${badge.className}`}>
                  {badge.label}
                </span>
              </div>
            </div>
            <div className="border-l border-[var(--lr-divider)] pl-5">
              <span className="lr-label">Actions</span>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-[var(--lr-ink)]">
                {state.balance.current}
              </div>
            </div>
            <div className="border-l border-[var(--lr-divider)] pl-5">
              <span className="lr-label">Campaign funds</span>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-[var(--lr-ink)]">
                {displayFunds(state.balance.funds)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {state.interpersonal && (
        <section
          aria-label="Interpersonal context"
          className="space-y-3 rounded-lg border border-[var(--lr-divider)] bg-[var(--lr-surface-subtle)] p-4 text-sm"
        >
          <p className="text-[var(--lr-ink)]">
            Observed political agreement:{" "}
            {state.interpersonal.politicalAgreement.agreement === null
              ? "Unknown"
              : `${Math.round(state.interpersonal.politicalAgreement.agreement * 100)}%`}
            {` (${Math.round(state.interpersonal.politicalAgreement.observedShare * 100)}% of positions known)`}
          </p>
          {typeof state.interpersonal.trust === "number" ||
          typeof state.interpersonal.affinity === "number" ? (
            <p className="text-[var(--lr-muted)]">
              Personal trust {state.interpersonal.trust ?? 0} · affinity{" "}
              {state.interpersonal.affinity ?? 0}
            </p>
          ) : (
            <p className="text-[var(--lr-muted)]">
              Personal trust and affinity are not yet established.
            </p>
          )}
          <h3 className="pt-1 font-semibold text-[var(--lr-ink)]">Recent interactions</h3>
          {state.interpersonal.recentInteractions.length ? (
            <ul className="space-y-1.5">
              {state.interpersonal.recentInteractions.map((interaction) => (
                <li key={interaction.receiptId} className="text-[var(--lr-muted)]">
                  <span className="font-mono text-xs text-[var(--lr-muted)]">
                    Turn {interaction.turn}:
                  </span>{" "}
                  {interaction.summary}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[var(--lr-muted)]">No recent interactions recorded.</p>
          )}
          <div className="border-t border-[var(--lr-divider)] pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-[var(--lr-ink)]">Political commitments</h3>
              <button
                type="button"
                disabled={commitmentBusy !== null || state.isRetired}
                onClick={reviewCommitments}
                className="lr-btn lr-btn-sm"
              >
                {commitmentBusy === "review" ? "Reviewing..." : "Review commitments"}
              </button>
            </div>
            {state.interpersonal.commitments?.length ? (
              <ul className="mt-3 space-y-2">
                {state.interpersonal.commitments.map((commitment) => (
                  <li
                    key={commitment.id}
                    className="rounded-md border border-[var(--lr-divider)] bg-[var(--lr-surface)] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--lr-ink)]">
                        {COMMITMENT_LABELS[commitment.kind]}
                      </span>
                      <span className="lr-pill uppercase tracking-wider">
                        {COMMITMENT_STATUS_LABELS[commitment.status]} · due turn{" "}
                        {commitment.dueTurn}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm text-[var(--lr-muted)]">{commitment.terms}</p>
                    {commitment.initiatedBy === "npp" && commitment.status === "offered" && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={commitmentBusy !== null || state.isRetired}
                          onClick={() => respondCommitment(commitment.id, true)}
                          className="lr-btn lr-btn-primary lr-btn-sm"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={commitmentBusy !== null || state.isRetired}
                          onClick={() => respondCommitment(commitment.id, false)}
                          className="lr-btn lr-btn-sm !border-[var(--lr-negative)]/50 !text-[var(--lr-negative)]"
                        >
                          Decline
                        </button>
                      </div>
                    )}
                    {(commitment.status === "offered" || commitment.status === "accepted") && (
                      <div className="mt-3">
                        <button
                          type="button"
                          disabled={commitmentBusy !== null || state.isRetired}
                          onClick={() => withdrawCommitment(commitment.id)}
                          className="lr-btn lr-btn-sm"
                        >
                          Withdraw
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-[var(--lr-muted)]">
                No commitments yet. Complete a paid interaction, then offer terms.
              </p>
            )}
            <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] sm:items-end">
              <label className="text-xs font-semibold text-[var(--lr-muted)]">
                Commitment type
                <select
                  value={commitmentKind}
                  onChange={(event) => setCommitmentKind(event.target.value as CommitmentKind)}
                  className="mt-1.5 h-9 w-full rounded-md border border-[var(--lr-divider)] bg-[var(--lr-surface)] px-2.5 text-sm text-[var(--lr-ink)] outline-none focus:border-[var(--lr-accent-border)]"
                >
                  {(Object.keys(COMMITMENT_LABELS) as CommitmentKind[]).map((kind) => (
                    <option key={kind} value={kind}>
                      {COMMITMENT_LABELS[kind]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-[var(--lr-muted)]">
                Terms
                <input
                  value={commitmentTerms}
                  maxLength={280}
                  onChange={(event) => setCommitmentTerms(event.target.value)}
                  placeholder="State what the politician should do"
                  className="mt-1.5 h-9 w-full rounded-md border border-[var(--lr-divider)] bg-[var(--lr-surface)] px-2.5 text-sm text-[var(--lr-ink)] placeholder:text-[var(--lr-muted)] outline-none focus:border-[var(--lr-accent-border)]"
                />
              </label>
              <button
                type="button"
                disabled={
                  commitmentBusy !== null || state.isRetired || commitmentTerms.trim().length === 0
                }
                onClick={offerCommitment}
                className="lr-btn lr-btn-primary lr-btn-sm"
              >
                {commitmentBusy === "offer" ? "Offering..." : "Offer commitment"}
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {state.actions.map((action) => {
          const disabled = !action.enabled || submitting === action.type || state.isRetired;
          const reasons: string[] = [];
          if (!action.meetsActions) {
            reasons.push(`Need ${action.actionCost} actions (have ${state.balance.current})`);
          }
          if (!action.meetsFunds) {
            reasons.push(
              `Need ${displayCompactFunds(action.fundCost)} funds (have ${displayCompactFunds(state.balance.funds)})`
            );
          }
          if (!action.meetsRelationship) {
            reasons.push(
              `Need rel >= ${action.minRelationship} (have ${state.relationship.score})`
            );
          }
          if (state.isRetired) reasons.push("NPP retired");
          return (
            <button
              key={action.type}
              type="button"
              disabled={disabled}
              onClick={() => openPicker(action)}
              className={`rounded-lg border bg-[var(--lr-surface-subtle)] p-4 text-left transition-colors hover:border-[var(--lr-accent-border)] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-[var(--lr-divider)] ${
                pickerOpen === action.type
                  ? "border-[var(--lr-accent-border)]"
                  : "border-[var(--lr-divider)]"
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--lr-ink)]">{action.label}</span>
                <span className="lr-pill uppercase tracking-wider">
                  {action.actionCost} Actions
                </span>
              </div>
              <p className="mb-2 text-sm leading-snug text-[var(--lr-muted)]">
                {action.description}
              </p>
              {action.fundCost > 0 && (
                <p className="mb-2 text-xs font-medium text-[var(--lr-positive)]">
                  {displayCompactFunds(action.fundCost)} campaign funds
                </p>
              )}
              <p className="text-xs font-medium text-[var(--lr-positive)]">{action.effectBlurb}</p>
              {action.availabilityNote && (
                <p className="mt-1 text-xs text-[var(--lr-info)]">{action.availabilityNote}</p>
              )}
              {reasons.length > 0 && (
                <p className="mt-1 text-xs text-[var(--lr-warning)]">{reasons.join(" | ")}</p>
              )}
            </button>
          );
        })}
      </div>

      {pickerOpen === "request_endorsement" && (
        <div className="space-y-3 rounded-lg border border-[var(--lr-accent-border)]/60 bg-[var(--lr-surface-subtle)] p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="lr-section-title !text-lg">
              Choose a candidacy for {nppName} to endorse
            </h3>
            <button type="button" onClick={closePicker} className="lr-btn lr-btn-ghost lr-btn-sm">
              Cancel
            </button>
          </div>
          <select
            value={selectedCandidacyId}
            onChange={(e) => setSelectedCandidacyId(e.target.value)}
            className="h-9 w-full rounded-md border border-[var(--lr-divider)] bg-[var(--lr-surface)] px-3 text-sm text-[var(--lr-ink)] outline-none focus:border-[var(--lr-accent-border)]"
          >
            {state.pickerOptions.candidacies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} - {c.electionLabel}
              </option>
            ))}
          </select>
          {selectedCandidacy && selectedCandidacyChip && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--lr-muted)]">
              <span
                className={`lr-pill uppercase tracking-wider ${selectedCandidacyChip.className}`}
              >
                {selectedCandidacyChip.label}
              </span>
              <span>
                This applies only to this active campaign. You will need to ask again in future
                races.
              </span>
            </div>
          )}
          <button
            type="button"
            disabled={
              submitting === "request_endorsement" ||
              !selectedCandidacyId ||
              !selectedCandidacy?.canRequest
            }
            onClick={confirmEndorsement}
            className="lr-btn lr-btn-primary"
          >
            {submitting === "request_endorsement"
              ? "Requesting..."
              : "Confirm - request endorsement"}
          </button>
        </div>
      )}

      {message && (
        <div
          role="status"
          className={`rounded-md border px-3 py-2 text-sm ${
            message.tone === "ok"
              ? "border-[var(--lr-positive)]/50 bg-[var(--lr-positive)]/10 text-[var(--lr-positive)]"
              : "border-[var(--lr-negative)]/50 bg-[var(--lr-negative)]/10 text-[var(--lr-negative)]"
          }`}
        >
          {message.text}
        </div>
      )}

      <p className="text-xs leading-relaxed text-[var(--lr-muted)]">
        These interactions spend your normal action pool and, for boost/reduce stat work, your
        campaign funds.
      </p>
    </section>
  );
}
