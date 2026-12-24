"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useToast } from "@/contexts/ToastContext";
import { apiErrorText } from "@/lib/errors/catalog";
import { formatScore } from "@/lib/ui/numbers";

interface Candidate {
  id: string;
  name: string;
  party: string;
}

interface Standing {
  characterId: string;
  name: string;
  races: number;
  averageBrier: number;
  bestBrier: number;
}

interface ForecastState {
  candidates: Candidate[];
  locked: boolean;
  entries: number;
  winnerId: string | null;
  myForecast: Record<string, number> | null;
  leaderboard: Standing[];
}

export function ForecastLeagueClient({ electionId }: { electionId: string }) {
  const { showToast } = useToast();
  const [state, setState] = useState<ForecastState | null>(null);
  const [values, setValues] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const response = await fetch(`/api/elections/${electionId}/forecast`, { cache: "no-store" });
      if (!response.ok) {
        setLoadError("The forecast league could not be loaded. Try again.");
        return;
      }
      const json = (await response.json()) as ForecastState;
      setState(json);
      setValues(json.myForecast ?? {});
    } catch {
      setLoadError("The forecast league could not be loaded. Check your connection and try again.");
    }
  }, [electionId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial league load
    void load();
  }, [load]);

  const totalWeight = useMemo(
    () =>
      state ? state.candidates.reduce((sum, candidate) => sum + (values[candidate.id] ?? 0), 0) : 0,
    [state, values]
  );
  const positivePicks = useMemo(
    () =>
      state ? state.candidates.filter((candidate) => (values[candidate.id] ?? 0) > 0).length : 0,
    [state, values]
  );

  async function submit() {
    setBusy(true);
    try {
      const response = await fetch(`/api/elections/${electionId}/forecast`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ probabilities: values }),
      });
      const json = await response.json();
      if (!response.ok) {
        showToast(apiErrorText(json, "Could not submit the forecast"), "error");
        return;
      }
      setValues((json as ForecastState).myForecast ?? values);
      await load();
      showToast("Forecast submitted", "success");
    } catch {
      showToast("Network error. Try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  if (loadError && !state) {
    return (
      <section className="lr-card lr-card-pad" role="alert">
        <h2 className="lr-section-title">Forecast league unavailable</h2>
        <p className="lr-meta mt-2">{loadError}</p>
        <button type="button" className="lr-btn lr-btn-sm mt-4" onClick={() => void load()}>
          Try again
        </button>
      </section>
    );
  }

  if (!state) {
    return (
      <section className="lr-card lr-card-pad" aria-busy="true">
        <div className="lr-skeleton h-5 w-48" />
        <div className="lr-skeleton mt-4 h-10 w-full" />
        <div className="lr-skeleton mt-2 h-10 w-full" />
        <p className="lr-meta mt-3">Loading the forecast league...</p>
      </section>
    );
  }

  const hasForecast = state.myForecast !== null;
  const canSubmit = !state.locked && positivePicks >= 2;

  return (
    <div className="space-y-5">
      <section className="lr-card lr-card-pad" aria-labelledby="forecast-entry-title">
        <div className="lr-row-wrap !items-start !justify-between">
          <div>
            <h2 id="forecast-entry-title" className="lr-section-title">
              Your forecast
            </h2>
            <p className="lr-meta mt-1 max-w-2xl">
              Give each candidate a weight. Weights are scaled across the field when saved, then
              scored with a multi-class Brier score once the race is certified. Lower scores are
              better. Entry is free and never changes a vote or a result.
            </p>
          </div>
          <span className="lr-status">
            {state.locked ? "Locked" : hasForecast ? "Submitted" : "Not submitted"}
          </span>
        </div>

        {state.candidates.length === 0 ? (
          <div className="lr-empty mt-4">
            <p className="lr-empty-strong">No candidates are on the ballot yet.</p>
            <p className="mt-1">The forecast opens when candidates enter this race.</p>
          </div>
        ) : (
          <>
            <div className="mt-4 overflow-hidden rounded border border-[var(--lr-card-border)]">
              <div className="hidden grid-cols-[minmax(0,1fr)_8rem] gap-4 bg-[var(--lr-surface-muted)] px-3 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--lr-muted)] sm:grid">
                <span>Candidate</span>
                <span className="text-right">Weight (%)</span>
              </div>
              <ul className="divide-y divide-[var(--lr-divider)]">
                {state.candidates.map((candidate) => (
                  <li
                    key={candidate.id}
                    className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_8rem] sm:gap-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--lr-ink)]">
                        {candidate.name}
                      </p>
                      <p className="lr-meta truncate">{candidate.party}</p>
                    </div>
                    <label className="flex items-center justify-end gap-1">
                      <span className="sr-only">{candidate.name} weight</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        inputMode="numeric"
                        disabled={state.locked}
                        value={Math.round((values[candidate.id] ?? 0) * 100)}
                        onChange={(event) =>
                          setValues((current) => ({
                            ...current,
                            [candidate.id]:
                              Math.max(0, Math.min(100, Number(event.target.value) || 0)) / 100,
                          }))
                        }
                        className="w-20 rounded border border-[var(--lr-card-border)] bg-[var(--lr-card-bg)] px-2 py-1 text-right text-sm tabular-nums text-[var(--lr-ink)] disabled:opacity-60"
                      />
                      <span className="text-xs text-[var(--lr-muted)]">%</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="lr-meta">
                {totalWeight > 0
                  ? `Your weights total ${Math.round(totalWeight * 100)}%. They are scaled to the field when saved.`
                  : "Enter a weight above zero for at least two candidates."}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {hasForecast && !state.locked ? (
                  <button
                    type="button"
                    className="lr-link text-sm font-semibold"
                    onClick={() => setValues(state.myForecast ?? {})}
                  >
                    Reset to submitted
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={busy || !canSubmit}
                  onClick={() => void submit()}
                  className="lr-btn lr-btn-sm lr-btn-primary"
                >
                  {busy ? "Saving..." : hasForecast ? "Update forecast" : "Submit forecast"}
                </button>
              </div>
            </div>
            <p className="lr-meta mt-3">
              {state.locked
                ? "Forecasts are locked because this race has closed."
                : `${state.entries} ${state.entries === 1 ? "entry" : "entries"} submitted so far.`}
            </p>
          </>
        )}
      </section>

      <section className="lr-card lr-card-pad" aria-labelledby="forecast-table-title">
        <div className="lr-row-wrap !items-start !justify-between">
          <div>
            <h2 id="forecast-table-title" className="lr-section-title">
              League table
            </h2>
            <p className="lr-meta mt-1">
              {state.winnerId
                ? "Scored against the certified result of this race and every completed race with entries."
                : "The table is scored once a race result is certified. Lower is better."}
            </p>
          </div>
          <span className="lr-meta">Average Brier score</span>
        </div>

        {state.leaderboard.length === 0 ? (
          <div className="lr-empty mt-4">
            <p className="lr-empty-strong">No scored forecasts yet.</p>
            <p className="mt-1">Enter this race to appear once the result is certified.</p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded border border-[var(--lr-card-border)]">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[var(--lr-surface-muted)] text-xs uppercase tracking-wide text-[var(--lr-muted)]">
                <tr>
                  <th scope="col" className="w-12 px-3 py-2 text-right">
                    Rank
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Forecaster
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Average
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Best
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Races
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--lr-divider)]">
                {state.leaderboard.map((row, index) => (
                  <tr key={row.characterId}>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--lr-muted)]">
                      {index + 1}
                    </td>
                    <td className="px-3 py-2 font-medium text-[var(--lr-ink)]">{row.name}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatScore(row.averageBrier, 3)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--lr-muted)]">
                      {formatScore(row.bestBrier, 3)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.races}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="lr-meta mt-3">
          Want to see the race itself?{" "}
          <Link href={`/elections/${electionId}`} className="lr-link font-semibold">
            Open the election
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
