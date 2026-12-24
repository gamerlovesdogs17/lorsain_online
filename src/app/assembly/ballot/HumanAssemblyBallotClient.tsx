"use client";

import { useState } from "react";
import { ASSEMBLY_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";

export interface AssemblyBallotCandidateView {
  id: string;
  name: string;
  party: string;
  partyName: string;
  isNPP: boolean;
}

export interface AssemblyBallotCastView {
  preferences: string[];
  castAtTurn: number;
}

export interface AssemblyBallotElectionView {
  electionId: string;
  districtId: string;
  districtName: string;
  provinceName: string;
  kind: "regular" | "special";
  seats: number;
  startTurn: number | null;
  endTurn: number | null;
  candidates: AssemblyBallotCandidateView[];
  castBallot: AssemblyBallotCastView | null;
}

export interface AssemblyBallotPageData {
  characterName: string;
  provinceName: string | null;
  isTerena: boolean;
  currentTurn: number;
  elections: AssemblyBallotElectionView[];
}

export function HumanAssemblyBallotClient({ data }: { data: AssemblyBallotPageData }) {
  const [ballots, setBallots] = useState<Record<string, AssemblyBallotCastView>>(() =>
    Object.fromEntries(
      data.elections
        .filter((election) => election.castBallot)
        .map((election) => [election.electionId, election.castBallot!])
    )
  );
  const [rankings, setRankings] = useState<Record<string, string[]>>({});
  const [busyElection, setBusyElection] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rankingFor = (electionId: string) => rankings[electionId] ?? [];
  const setRanking = (electionId: string, next: string[]) =>
    setRankings((current) => ({ ...current, [electionId]: next }));
  const addCandidate = (electionId: string, candidateId: string) =>
    setRanking(electionId, [...rankingFor(electionId), candidateId]);
  const removeCandidate = (electionId: string, candidateId: string) =>
    setRanking(
      electionId,
      rankingFor(electionId).filter((id) => id !== candidateId)
    );
  const moveCandidate = (electionId: string, index: number, direction: -1 | 1) => {
    const current = [...rankingFor(electionId)];
    const target = index + direction;
    if (target < 0 || target >= current.length) return;
    [current[index], current[target]] = [current[target]!, current[index]!];
    setRanking(electionId, current);
  };

  async function submitBallot(electionId: string) {
    const preferences = rankingFor(electionId);
    if (preferences.length === 0) {
      setError("Rank at least one candidate before casting your ballot.");
      return;
    }
    setBusyElection(electionId);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/country/ter/assembly/ballot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ electionId, preferences }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ballot?: {
          electionId?: string;
          preferences?: string[];
          castAtTurn?: number;
        };
        message?: string;
        error?: string;
      } | null;
      if (!response.ok || !payload?.ballot?.preferences) {
        setError(payload?.error ?? "Your ballot could not be recorded. Try again.");
        return;
      }
      const castBallot: AssemblyBallotCastView = {
        preferences: payload.ballot.preferences,
        castAtTurn: payload.ballot.castAtTurn ?? data.currentTurn,
      };
      setBallots((current) => ({ ...current, [electionId]: castBallot }));
      setRanking(electionId, []);
      setMessage(payload.message ?? "Your ranked ballot has been recorded.");
    } catch {
      setError("Your ballot could not be recorded. Check your connection and try again.");
    } finally {
      setBusyElection(null);
    }
  }

  return (
    <main className="lr-page">
      <div className="lr-container space-y-6 pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="National Assembly of Terena · District contests"
          title="Assembly ballot"
          lede={`Signed in as ${data.characterName}${data.provinceName ? `, ${data.provinceName}` : ""}. One ballot per character in each election. A cast ballot cannot be changed.`}
          emblem="elections"
          tabs={ASSEMBLY_NAV}
          tabLabel="Assembly sections"
        />

        {message ? (
          <div role="status" aria-live="polite" className="lr-card lr-card-pad">
            {message}
          </div>
        ) : null}
        {error ? (
          <div role="alert" className="lr-card lr-card-pad">
            {error}
          </div>
        ) : null}

        {!data.isTerena ? (
          <section className="lr-card lr-card-pad">
            <p>Only Terenan residents can vote in National Assembly elections.</p>
          </section>
        ) : data.elections.length === 0 ? (
          <section className="lr-card lr-card-pad">
            <p>No Assembly elections are open for voting right now.</p>
          </section>
        ) : (
          data.elections.map((election) => {
            const castBallot = ballots[election.electionId] ?? election.castBallot;
            const ranking = rankingFor(election.electionId);
            const candidateById = new Map(
              election.candidates.map((candidate) => [candidate.id, candidate])
            );
            const isBusy = busyElection === election.electionId;
            return (
              <section
                key={election.electionId}
                className="lr-card lr-card-pad space-y-4"
                aria-labelledby={`election-${election.electionId}`}
              >
                <div className="space-y-1">
                  <h2 id={`election-${election.electionId}`} className="text-xl font-semibold">
                    {election.districtName}
                  </h2>
                  <p className="text-sm opacity-80">
                    {election.kind === "special"
                      ? "Assembly by-election"
                      : "National Assembly election"}{" "}
                    in {election.provinceName}. {election.seats}{" "}
                    {election.seats === 1 ? "seat" : "seats"}.
                  </p>
                </div>

                {castBallot ? (
                  <div className="space-y-2">
                    <h3 className="font-semibold">Your recorded ballot</h3>
                    <p className="text-sm opacity-80">
                      Recorded on turn {castBallot.castAtTurn}. Your ballot cannot be changed.
                    </p>
                    <ol className="list-decimal space-y-1 pl-5">
                      {castBallot.preferences.map((id) => {
                        const candidate = candidateById.get(id);
                        return (
                          <li key={id}>
                            {candidate
                              ? `${candidate.name} (${candidate.partyName})`
                              : "Candidate no longer on the ballot"}
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ) : election.candidates.length === 0 ? (
                  <p>No candidates are on the ballot in this election yet.</p>
                ) : (
                  <div className="space-y-4">
                    <p className="text-sm opacity-80">
                      Rank candidates in your order of preference. You may rank as many or as few
                      candidates as you wish. Ranking more candidates lets your vote transfer if
                      your first choice is eliminated.
                    </p>

                    <div>
                      <h3 className="mb-2 font-semibold">Ranked choices</h3>
                      {ranking.length === 0 ? (
                        <p className="text-sm opacity-80">No candidates ranked yet.</p>
                      ) : (
                        <ol className="space-y-2">
                          {ranking.map((id, index) => {
                            const candidate = candidateById.get(id);
                            if (!candidate) return null;
                            return (
                              <li
                                key={id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--lr-card-border)] bg-[var(--lr-surface-subtle)] px-3 py-2"
                              >
                                <span>
                                  {index + 1}. {candidate.name} ({candidate.partyName})
                                </span>
                                <span className="flex gap-2">
                                  <button
                                    type="button"
                                    className="lr-btn lr-btn-sm"
                                    onClick={() => moveCandidate(election.electionId, index, -1)}
                                    disabled={index === 0 || isBusy}
                                    aria-label={`Move ${candidate.name} up`}
                                  >
                                    Move up
                                  </button>
                                  <button
                                    type="button"
                                    className="lr-btn lr-btn-sm"
                                    onClick={() => moveCandidate(election.electionId, index, 1)}
                                    disabled={index === ranking.length - 1 || isBusy}
                                    aria-label={`Move ${candidate.name} down`}
                                  >
                                    Move down
                                  </button>
                                  <button
                                    type="button"
                                    className="lr-btn lr-btn-sm"
                                    onClick={() => removeCandidate(election.electionId, id)}
                                    disabled={isBusy}
                                    aria-label={`Remove ${candidate.name} from your ranking`}
                                  >
                                    Remove
                                  </button>
                                </span>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>

                    <div>
                      <h3 className="mb-2 font-semibold">Candidates</h3>
                      <ul className="space-y-2">
                        {election.candidates.map((candidate) => {
                          const position = ranking.indexOf(candidate.id);
                          return (
                            <li
                              key={candidate.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--lr-card-border)] px-3 py-2"
                            >
                              <span>
                                <span className="font-medium">{candidate.name}</span>{" "}
                                <span className="text-sm opacity-80">{candidate.partyName}</span>
                              </span>
                              {position >= 0 ? (
                                <span className="text-sm opacity-80">Ranked {position + 1}</span>
                              ) : (
                                <button
                                  type="button"
                                  className="lr-btn lr-btn-sm"
                                  onClick={() => addCandidate(election.electionId, candidate.id)}
                                  disabled={isBusy}
                                  aria-label={`Add ${candidate.name} to your ranking`}
                                >
                                  Add to ranking
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        className="lr-btn lr-btn-primary"
                        onClick={() => submitBallot(election.electionId)}
                        disabled={isBusy || ranking.length === 0}
                      >
                        {isBusy ? "Recording ballot..." : "Cast ranked ballot"}
                      </button>
                      <span className="text-sm opacity-80">
                        Your ballot is final once you submit it.
                      </span>
                    </div>
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>
    </main>
  );
}
