"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatLorsainPercent } from "@/lib/currency/lorsainCurrency";
import { apiErrorText } from "@/lib/errors/catalog";
import { useToast } from "@/contexts/ToastContext";
import { CrisisLeverList } from "@/components/crises/CrisisLeverList";
import { CrisisEffectChip } from "@/components/crises/CrisisRowParts";
import { formatLorsainCompact } from "@/lib/currency/lorsainCurrency";
import type { Crisis, CrisisDecisionNode, CrisisInteraction } from "@/lib/db/types/crisis";
import type { CrisisV2Summary } from "@/lib/crises/queries/crisisV2View";
import type { CampaignRequirementResult } from "@/lib/livingConflict/campaign";

interface ActiveCrisisEntry {
  crisis: Crisis;
  interaction: CrisisInteraction | null;
  currentNode: CrisisDecisionNode | null;
  canInteract: boolean;
  timeRemainingMinutes: number | null;
  hasContributed: boolean;
  optionAvailability: Record<string, CampaignRequirementResult> | null;
  v2: CrisisV2Summary | null;
}

function formatTimeRemaining(minutes: number): string {
  if (minutes <= 0) return "Expired";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
}

function aidDefaults(node: CrisisDecisionNode): { max: number; initial: number } {
  const max = Math.round((node.aidMaxPctGdp ?? 0.02) * 10000) / 100;
  const initial = Math.round((node.aidDefaultPctGdp ?? 0.005) * 10000) / 100;
  return {
    max: Math.max(max, 0.01),
    initial: Math.max(Math.min(initial, Math.max(max, 0.01)), 0.01),
  };
}

function DecisionPanel({
  entry,
  onSubmitted,
}: {
  entry: ActiveCrisisEntry;
  onSubmitted: () => Promise<void> | void;
}) {
  const {
    crisis,
    interaction,
    currentNode,
    canInteract,
    timeRemainingMinutes,
    hasContributed,
    optionAvailability,
  } = entry;
  const { showToast } = useToast();
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const defaults = useMemo(
    () => (currentNode?.type === "aid" ? aidDefaults(currentNode) : { max: 0, initial: 0 }),
    [currentNode]
  );
  const [aidPctByNode, setAidPctByNode] = useState<Record<string, number>>({});

  if (!canInteract || !currentNode) return null;

  const crisisId = crisis._id.toString();
  const currentNodeId = currentNode.nodeId;
  const aidPct = aidPctByNode[currentNodeId] ?? defaults.initial;

  async function submit(body: Record<string, unknown>, key: string, success: string) {
    setPending(key);
    setError(null);
    try {
      const res = await fetch(`/api/crises/${crisisId}/interact`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(apiErrorText(data, "Could not submit this response"));
        return;
      }
      showToast(success, "success");
      await onSubmitted();
      router.refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="rounded-lg border border-card-border bg-background/40 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-body font-semibold text-foreground">{currentNode.title}</h3>
        {timeRemainingMinutes !== null && (
          <span className="shrink-0 text-body-sm font-semibold text-warning tabular-nums">
            {timeRemainingMinutes > 0
              ? `${formatTimeRemaining(timeRemainingMinutes)} left`
              : "Expired"}
          </span>
        )}
      </div>
      <p className="mt-1 text-body-sm text-muted">{currentNode.description}</p>

      {currentNode.type === "collective" && interaction && (
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between text-body-sm">
            <span className="text-muted">Response fund</span>
            <span className="tabular-nums">
              {formatLorsainCompact(interaction.collectiveCurrent)} /{" "}
              {formatLorsainCompact(interaction.collectiveTarget ?? 0)}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all"
              style={{
                width: `${Math.min(
                  100,
                  (interaction.collectiveCurrent / (interaction.collectiveTarget ?? 1)) * 100
                )}%`,
              }}
            />
          </div>
          {interaction.contributors.length > 0 && (
            <p className="mt-1 text-body-sm text-muted">
              {interaction.contributors.length} contributor
              {interaction.contributors.length === 1 ? "" : "s"}
            </p>
          )}
        </div>
      )}

      {currentNode.type === "aid" && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-[180px] flex-col gap-1 text-body-sm text-muted">
              Aid pledge, percent of GDP
              <input
                type="number"
                min={0.01}
                max={defaults.max}
                step={0.01}
                value={aidPct}
                onChange={(event) =>
                  setAidPctByNode((prev) => ({
                    ...prev,
                    [currentNodeId]: Number(event.target.value),
                  }))
                }
                className="lr-input"
                aria-label="Aid pledge, percent of GDP"
              />
            </label>
            <button
              type="button"
              className="lr-btn lr-btn-primary lr-btn-sm"
              disabled={
                pending !== null || !Number.isFinite(aidPct) || aidPct <= 0 || aidPct > defaults.max
              }
              onClick={() =>
                void submit(
                  { pctGdp: aidPct / 100 },
                  `aid:${currentNodeId}`,
                  "Aid pledge submitted"
                )
              }
            >
              {pending === `aid:${currentNodeId}` ? "Submitting..." : "Pledge aid"}
            </button>
          </div>
          <p className="text-body-sm text-muted">
            Maximum pledge: {formatLorsainPercent(defaults.max, 2)} of national GDP. A pledge files
            an aid appropriation and commits the amount if the bill passes.
          </p>
          {currentNode.options && currentNode.options.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {currentNode.options.map((option) => {
                const key = `decline:${option.optionId}`;
                return (
                  <button
                    key={option.optionId}
                    type="button"
                    disabled={pending !== null}
                    onClick={() =>
                      void submit(
                        { optionId: option.optionId, decline: true },
                        key,
                        "Decision submitted"
                      )
                    }
                    className="rounded-lg border border-card-border bg-background/40 p-3 text-left transition-colors hover:border-primary/50 hover:bg-card-elevated disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="block text-body font-medium text-foreground">
                      {option.label}
                    </span>
                    <span className="mt-0.5 block text-body-sm text-muted">
                      {option.description}
                    </span>
                    {option.effects.length > 0 && (
                      <span className="mt-2 flex flex-wrap gap-1">
                        {option.effects.map((effect, index) => (
                          <CrisisEffectChip key={index} effect={effect} />
                        ))}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {currentNode.type !== "aid" && currentNode.options && currentNode.options.length > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {currentNode.options.map((option) => {
            const key = `option:${option.optionId}`;
            const availability = optionAvailability?.[option.optionId];
            const disabled =
              pending !== null ||
              availability?.eligible === false ||
              (currentNode.type === "collective" && hasContributed);
            return (
              <button
                key={option.optionId}
                type="button"
                disabled={disabled}
                onClick={() =>
                  void submit({ optionId: option.optionId }, key, "Decision submitted")
                }
                className="rounded-lg border border-card-border bg-background/40 p-3 text-left transition-colors hover:border-primary/50 hover:bg-card-elevated disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="block text-body font-medium text-foreground">{option.label}</span>
                <span className="mt-0.5 block text-body-sm text-muted">{option.description}</span>
                {availability?.eligible === false && (
                  <span className="mt-2 block space-y-0.5 text-body-sm text-error">
                    {availability.reasons.map((reason) => (
                      <span key={reason} className="block">
                        {reason}
                      </span>
                    ))}
                  </span>
                )}
                {option.collectiveContribution != null && (
                  <span className="mt-1 block text-body-sm text-primary">
                    Contribute {formatLorsainCompact(option.collectiveContribution)}
                  </span>
                )}
                {option.effects.length > 0 && (
                  <span className="mt-2 flex flex-wrap gap-1">
                    {option.effects.map((effect, index) => (
                      <CrisisEffectChip key={index} effect={effect} />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {error && <p className="mt-2 text-body-sm text-error">{error}</p>}
    </div>
  );
}

/**
 * The viewer's open crisis responses. Loads the character-scoped crisis feed
 * and renders each available decision or lever here.
 */
export function SituationRoomActions({ hasCharacter }: { hasCharacter: boolean }) {
  const [entries, setEntries] = useState<ActiveCrisisEntry[]>([]);
  const [loading, setLoading] = useState(hasCharacter);
  const [error, setError] = useState<string | null>(null);
  const searchParams = useSearchParams();
  const focusedId = searchParams.get("crisis");

  const load = useCallback(async () => {
    if (!hasCharacter) return;
    try {
      const res = await fetch("/api/crises/active-for-character", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(apiErrorText(data, "Could not load your crisis actions"));
        return;
      }
      setError(null);
      setEntries(Array.isArray(data.crises) ? (data.crises as ActiveCrisisEntry[]) : []);
    } catch {
      setError("Could not load your crisis actions. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [hasCharacter]);

  useEffect(() => {
    void load();
    if (!hasCharacter) return;
    const timer = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(timer);
  }, [load, hasCharacter]);

  useEffect(() => {
    if (!focusedId || loading) return;
    const target = document.getElementById(`crisis-${focusedId}`);
    if (target) target.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [focusedId, loading]);

  const actionable = entries.filter(
    (entry) => (entry.canInteract && entry.currentNode) || (entry.v2?.levers.length ?? 0) > 0
  );

  if (!hasCharacter) {
    return (
      <section className="lr-card lr-card-pad" aria-labelledby="crisis-actions-heading">
        <h2 id="crisis-actions-heading" className="lr-section-title">
          Your response actions
        </h2>
        <p className="mt-2 text-body text-muted">
          Crisis decisions belong to the offices and roles a character holds. Sign in with a
          character to see the responses open to you.
        </p>
        <Link href="/login" className="lr-btn lr-btn-primary lr-btn-sm mt-3 inline-flex">
          Sign in
        </Link>
      </section>
    );
  }

  return (
    <section className="space-y-4" aria-labelledby="crisis-actions-heading">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="crisis-actions-heading" className="lr-section-title">
            Your response actions
          </h2>
          <p className="lr-meta mt-1">
            Decisions and levers open to your character now, using the authority of the office you
            hold.
          </p>
        </div>
        <button
          type="button"
          className="lr-btn lr-btn-secondary lr-btn-sm"
          onClick={() => void load()}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      {loading && (
        <div className="lr-card lr-card-pad text-body text-muted" role="status">
          Loading your available responses...
        </div>
      )}

      {!loading && error && (
        <div className="lr-alert lr-alert-error" role="alert">
          {error}
        </div>
      )}

      {!loading && !error && actionable.length === 0 && (
        <div className="lr-card lr-card-pad text-body text-muted">
          There are no crisis decisions or levers open to your character right now.
        </div>
      )}

      {!loading &&
        actionable.map((entry) => {
          const id = entry.crisis._id.toString();
          const levers = entry.v2?.levers ?? [];
          return (
            <article
              key={id}
              id={`respond-${id}`}
              className="lr-card lr-card-pad scroll-mt-24 space-y-3"
            >
              <header className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-body font-semibold text-foreground">{entry.crisis.name}</h3>
                  <p className="text-body-sm text-muted">{entry.crisis.description}</p>
                </div>
                <Link href={`#crisis-${id}`} className="lr-link text-body-sm">
                  Crisis details
                </Link>
              </header>

              {levers.length > 0 && (
                <CrisisLeverList
                  crisisId={id}
                  levers={levers}
                  corporations={entry.v2?.corporations ?? []}
                  onPulled={() => void load()}
                />
              )}

              <DecisionPanel
                entry={entry}
                onSubmitted={async () => {
                  await load();
                }}
              />
            </article>
          );
        })}
    </section>
  );
}
