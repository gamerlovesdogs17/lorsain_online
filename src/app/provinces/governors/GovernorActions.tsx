"use client";

import { useState } from "react";
import type { TerenaGovernorElectionView } from "@/lib/countries/ter/governorRead";

const API = "/api/country/ter/executive?resource=governors";

export interface GovernorContestOption {
  provinceId: string;
  provinceName: string;
  election: TerenaGovernorElectionView;
}

export function GovernorActions({
  signedIn,
  homeProvinceId,
  contests,
}: {
  signedIn: boolean;
  homeProvinceId: string | null;
  contests: GovernorContestOption[];
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rankings, setRankings] = useState<Record<string, string[]>>({});

  if (contests.length === 0) return null;

  const act = async (key: string, body: Record<string, unknown>) => {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
        applied?: boolean;
      };
      if (!res.ok) {
        setError(
          typeof data.error === "string" ? data.error : "The action could not be completed."
        );
      } else {
        setMessage(
          typeof data.message === "string"
            ? data.message
            : data.applied
              ? "Your action was recorded."
              : "Your action was already recorded."
        );
        window.location.reload();
      }
    } catch {
      setError("The action could not be completed.");
    } finally {
      setBusy(null);
    }
  };

  const rankingFor = (electionId: string) => rankings[electionId] ?? [];
  const addRanking = (electionId: string, candidateId: string) => {
    const current = rankingFor(electionId);
    if (current.includes(candidateId)) return;
    setRankings({ ...rankings, [electionId]: [...current, candidateId] });
  };
  const removeRanking = (electionId: string, candidateId: string) => {
    setRankings({
      ...rankings,
      [electionId]: rankingFor(electionId).filter((id) => id !== candidateId),
    });
  };

  return (
    <section className="lr-card lr-card-pad mt-6" aria-labelledby="governor-actions-heading">
      <h2 id="governor-actions-heading" className="lr-section-title">
        Open governor contests
      </h2>
      {message ? <div className="lr-alert mt-3">{message}</div> : null}
      {error ? (
        <div className="lr-alert lr-alert-error mt-3" role="alert">
          {error}
        </div>
      ) : null}
      {!signedIn ? (
        <p className="lr-meta mt-2 text-sm">
          Sign in with a Terena character to file as a candidate or cast a ranked ballot.
        </p>
      ) : null}
      <div className="mt-3 space-y-4">
        {contests.map(({ provinceId, provinceName, election }) => {
          const activeCandidates = election.candidates.filter((row) => row.status === "active");
          const ranking = rankingFor(election.id);
          const votingOpen = signedIn && election.votingOpen && activeCandidates.length > 0;
          return (
            <article
              key={election.id}
              className="rounded border border-[var(--lr-card-border)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold">{provinceName}</h3>
                  <p className="lr-meta mt-1 text-xs">
                    {election.reason === "vacancy" ? "Vacancy election" : "Regular election"} ·
                    filing {election.filingOpen ? "open" : "closed"} · voting{" "}
                    {election.votingOpen ? "open" : "closed"} · closes turn {election.endTurn}
                  </p>
                </div>
                {signedIn && election.filingOpen ? (
                  <button
                    type="button"
                    disabled={busy != null}
                    onClick={() =>
                      void act(`file-${election.id}`, {
                        action: "file_candidacy",
                        provinceId,
                      })
                    }
                    className="lr-btn lr-btn-sm"
                  >
                    File candidacy
                    {homeProvinceId === provinceId ? " in your province" : ""}
                  </button>
                ) : null}
              </div>
              <ul className="mt-3 space-y-2 text-sm">
                {activeCandidates.map((candidate) => (
                  <li
                    key={candidate.id}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      {candidate.name} ({candidate.partyName})
                    </span>
                    {votingOpen ? (
                      <button
                        type="button"
                        disabled={ranking.includes(candidate.id) || busy != null}
                        onClick={() => addRanking(election.id, candidate.id)}
                        className="rounded border border-[var(--lr-card-border)] px-2 py-1 text-xs disabled:opacity-50"
                      >
                        Add to ranking
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {votingOpen ? (
                <div className="mt-3 rounded border border-[var(--lr-card-border)] p-3">
                  <p className="text-sm font-medium">Your ranking</p>
                  {ranking.length === 0 ? (
                    <p className="lr-meta mt-1 text-xs">Add candidates in your preferred order.</p>
                  ) : (
                    <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
                      {ranking.map((candidateId) => {
                        const candidate = activeCandidates.find((row) => row.id === candidateId);
                        return (
                          <li key={candidateId} className="flex items-center justify-between gap-2">
                            <span>{candidate?.name ?? "Candidate"}</span>
                            <button
                              type="button"
                              disabled={busy != null}
                              onClick={() => removeRanking(election.id, candidateId)}
                              className="text-xs underline disabled:opacity-50"
                            >
                              Remove
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                  <button
                    type="button"
                    disabled={busy != null || ranking.length === 0}
                    onClick={() =>
                      void act(`vote-${election.id}`, {
                        action: "cast_ballot",
                        electionId: election.id,
                        rankings: ranking,
                      })
                    }
                    className="lr-btn lr-btn-sm mt-3"
                  >
                    Cast ranked ballot
                  </button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
