"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type {
  SpeakerElectionRead,
  SpeakerElectionReadModel,
} from "@/lib/countries/ter/legislature/speakerElectionRead";

const STAGE_LABEL: Record<string, string> = {
  nominating: "Nominations open",
  voting: "Voting open",
  runoff: "Runoff",
  completed: "Election complete",
  failed: "Election voided",
};

const REASON_LABEL: Record<string, string> = {
  regular: "Regular term opening",
  vacancy: "Office vacancy",
  suspension: "Acting-President duty suspension",
  "lost-mandate": "Outgoing Speaker lost the Assembly mandate",
  retirement: "Speaker retirement",
  death: "Speaker death",
};

const ENDED_REASON_LABEL: Record<string, string> = {
  "term-ended": "Term ended with the Assembly",
  "lost-mandate": "Lost Assembly mandate",
  suspension: "Suspended as Acting President",
  death: "Died in office",
  retirement: "Retired from office",
  vacancy: "Office vacant",
  "replaced-by-election": "Replaced by election",
  superseded: "Superseded",
};

function candidateLink(candidate: { sequentialId: number | null; isNPP: boolean }, name: string) {
  if (!candidate.sequentialId) return name;
  return (
    <Link
      href={
        candidate.isNPP
          ? `/politicians/npp/${candidate.sequentialId}`
          : `/character/${candidate.sequentialId}`
      }
      className="lr-link"
    >
      {name}
    </Link>
  );
}

function ElectionDetail({
  election,
  model,
  onAction,
  busy,
}: {
  election: SpeakerElectionRead;
  model: SpeakerElectionReadModel;
  onAction?: (body: Record<string, unknown>) => Promise<void>;
  busy: boolean;
}) {
  const [selectedCandidate, setSelectedCandidate] = useState<string>(
    model.viewer?.ballotCandidateId ?? ""
  );
  const currentRound =
    election.stage === "runoff"
      ? election.rounds.find((round) => round.round === 2)
      : election.rounds.find((round) => round.round === 1);
  const isActive = election.status === "active";
  const votingRound = election.stage === "voting" || election.stage === "runoff";
  const ballotCandidates = election.candidates.filter((candidate) =>
    currentRound?.candidateIds.includes(candidate.id)
  );
  const positions = election.partyPositions.filter((position) =>
    election.stage === "runoff" ? position.round === 2 : position.round === 1
  );
  const roundsCounted = election.rounds.filter(
    (round) => round.endedTurn != null || round.outcome !== "pending"
  );
  const action = async (body: Record<string, unknown>) => {
    if (onAction) await onAction(body);
  };

  return (
    <div className="mt-4 space-y-4" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="lr-status">{STAGE_LABEL[election.stage] ?? election.stage}</span>
        <span className="lr-meta">
          {REASON_LABEL[election.reason] ?? election.reason} · term {election.termCycle}-
          {election.termEnd.slice(0, 4)}
        </span>
      </div>
      {isActive ? (
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="lr-kv">
            <dt>Nominations close</dt>
            <dd>Turn {election.nominationEndsTurn}</dd>
          </div>
          <div className="lr-kv">
            <dt>Voting opens</dt>
            <dd>Turn {election.votingStartsTurn}</dd>
          </div>
          <div className="lr-kv">
            <dt>{election.stage === "runoff" ? "Runoff closes" : "Voting closes"}</dt>
            <dd>
              Turn{" "}
              {election.stage === "runoff"
                ? (election.runoffEndsTurn ?? election.votingEndsTurn)
                : election.votingEndsTurn}
            </dd>
          </div>
          <div className="lr-kv">
            <dt>Ballots recorded</dt>
            <dd>
              {election.ballotsCast} · quorum {election.quorum} of {election.totalSeats}
            </dd>
          </div>
        </div>
      ) : (
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="lr-kv">
            <dt>Winner</dt>
            <dd>{election.winnerName ?? "Not elected"}</dd>
          </div>
          <div className="lr-kv">
            <dt>Party</dt>
            <dd>{election.winnerPartyName ?? "—"}</dd>
          </div>
          <div className="lr-kv">
            <dt>Ballots cast / quorum</dt>
            <dd>
              {election.ballotsCast} / {election.quorum}
            </dd>
          </div>
          <div className="lr-kv">
            <dt>Recorded rounds</dt>
            <dd>{roundsCounted.length}</dd>
          </div>
        </div>
      )}
      {election.proceduralOfficer ? (
        <p className="lr-meta">
          Presiding officer for this election:{" "}
          <span className="font-semibold text-[var(--lr-ink-soft)]">
            {election.proceduralOfficer.name}
          </span>
          . This temporary procedural chair administers the election only and may not schedule
          legislation or exercise ordinary Speaker authority.
        </p>
      ) : null}

      <div>
        <h3 className="text-sm font-semibold text-[var(--lr-ink-soft)]">
          {isActive && election.stage === "nominating" ? "Candidates" : "Candidates and results"}
        </h3>
        {election.candidates.length === 0 ? (
          <p className="lr-meta mt-2">
            No member has yet been nominated. Any seated Assembly member may stand.
          </p>
        ) : (
          <div className="lr-table-wrap mt-2">
            <table className="lr-table">
              <thead>
                <tr>
                  <th scope="col">Candidate</th>
                  <th scope="col">Party</th>
                  <th scope="col">Nominated by</th>
                  <th scope="col" className="text-right">
                    R1
                  </th>
                  {election.rounds.some((round) => round.round === 2) ? (
                    <th scope="col" className="text-right">
                      R2
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {election.candidates.map((candidate) => {
                  const round1 = election.rounds.find((round) => round.round === 1);
                  const round2 = election.rounds.find((round) => round.round === 2);
                  const showR1 = round1?.endedTurn != null || round1?.outcome === "no-quorum";
                  const showR2 = round2?.endedTurn != null || round2?.outcome === "no-quorum";
                  return (
                    <tr key={candidate.id}>
                      <th scope="row">
                        <span className="block font-medium">
                          {candidateLink(candidate, candidate.name)}
                        </span>
                        {candidate.nominationReason ? (
                          <span className="mt-0.5 block text-xs font-normal text-[var(--lr-muted)]">
                            {candidate.nominationReason}
                          </span>
                        ) : null}
                      </th>
                      <td>{candidate.partyName}</td>
                      <td className="text-sm">
                        {candidate.nominatedBy === "party_caucus"
                          ? "Party caucus"
                          : "Self (member)"}
                        {candidate.result ? ` · ${candidate.result}` : ""}
                      </td>
                      <td className="text-right tabular-nums">
                        {showR1 && round1 ? (round1.votes[candidate.id] ?? 0) : "—"}
                      </td>
                      {election.rounds.some((round) => round.round === 2) ? (
                        <td className="text-right tabular-nums">
                          {showR2 && round2 ? (round2.votes[candidate.id] ?? 0) : "—"}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {positions.length > 0 ? (
        <div>
          <h3 className="text-sm font-semibold text-[var(--lr-ink-soft)]">
            {election.stage === "runoff" ? "Party runoff positions" : "Party positions"}
          </h3>
          <ul className="mt-2 grid gap-x-5 gap-y-1 text-sm sm:grid-cols-2">
            {positions.map((position) => (
              <li
                key={`${position.round}-${position.partyId}-${position.candidateId ?? "none"}`}
                className="flex items-baseline justify-between gap-3 border-b border-[var(--lr-divider)] py-1"
              >
                <span className="text-[var(--lr-muted)]">{position.partyName}</span>
                <span className="text-right font-medium">
                  {position.candidateName ?? "No nominee"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {roundsCounted.length > 0 ? (
        <div>
          <h3 className="text-sm font-semibold text-[var(--lr-ink-soft)]">Round record</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {roundsCounted.map((round) => {
              const winner = election.candidates.find(
                (candidate) => candidate.id === round.winnerCandidateId
              );
              const label =
                round.outcome === "elected"
                  ? `${winner?.name ?? "Winner"} elected`
                  : round.outcome === "tie-resolved"
                    ? `${winner?.name ?? "Winner"} resolved by tie-break (${round.tieBreak ?? "stable rule"})`
                    : round.outcome === "runoff"
                      ? "No majority — runoff required"
                      : round.outcome === "no-quorum"
                        ? "Quorum not met — ballot extended"
                        : "Counting";
              return (
                <li
                  key={round.round}
                  className="rounded border border-[var(--lr-card-border)] px-3 py-2"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold">
                      Round {round.round}: {label}
                    </span>
                    <span className="text-xs tabular-nums text-[var(--lr-muted)]">
                      {round.ballotsCast} cast · quorum {round.quorum} · majority{" "}
                      {round.majorityThreshold}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--lr-muted)]">
                    {round.candidateIds.map((id) => {
                      const candidate = election.candidates.find((row) => row.id === id);
                      return (
                        <span key={id}>
                          {candidate?.name ?? id}:{" "}
                          <strong className="text-[var(--lr-ink-soft)]">
                            {round.votes[id] ?? 0}
                          </strong>
                        </span>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {isActive && model.viewer ? (
        <div className="rounded border border-[var(--lr-card-border)] bg-[var(--lr-surface-subtle)] p-3">
          <p className="text-sm font-semibold text-[var(--lr-ink-soft)]">
            Your participation as {model.viewer.name}
          </p>
          {model.viewer.isSuspended ? (
            <p className="lr-meta mt-1">
              Your Assembly duties are suspended while serving as Acting President. You may not
              stand or vote in this election; a successor Speaker is being elected.
            </p>
          ) : !model.viewer.isSeatedMember ? (
            <p className="lr-meta mt-1">
              Only seated members of the National Assembly may stand for Speaker or vote.
            </p>
          ) : (
            <div className="mt-2 space-y-3">
              {election.stage === "nominating" ? (
                model.viewer.hasNominated ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm">You are standing for Speaker.</span>
                    <button
                      type="button"
                      className="lr-btn lr-btn-sm"
                      disabled={busy}
                      onClick={() => void action({ action: "withdraw" })}
                    >
                      Withdraw candidacy
                    </button>
                  </div>
                ) : model.viewer.canNominate ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm">
                      Nominations are open to every seated member, including human-controlled
                      members.
                    </span>
                    <button
                      type="button"
                      className="lr-btn lr-btn-sm lr-btn-primary"
                      disabled={busy}
                      onClick={() => void action({ action: "nominate" })}
                    >
                      {busy ? "Submitting…" : "Stand for Speaker"}
                    </button>
                  </div>
                ) : (
                  <p className="lr-meta">The nomination window is closed.</p>
                )
              ) : null}
              {votingRound ? (
                model.viewer.canVote ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        htmlFor="speaker-ballot-candidate"
                        className="text-sm font-medium text-[var(--lr-ink-soft)]"
                      >
                        Ballot
                      </label>
                      <select
                        id="speaker-ballot-candidate"
                        className="lr-select"
                        value={selectedCandidate}
                        onChange={(event) => setSelectedCandidate(event.target.value)}
                        disabled={busy}
                      >
                        <option value="">Select a candidate</option>
                        {ballotCandidates.map((candidate) => (
                          <option key={candidate.id} value={candidate.id}>
                            {candidate.name} — {candidate.partyName}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="lr-btn lr-btn-sm lr-btn-primary"
                        disabled={busy || !selectedCandidate}
                        onClick={() =>
                          void action({ action: "vote", candidateId: selectedCandidate })
                        }
                      >
                        {busy
                          ? "Recording…"
                          : model.viewer?.ballotCandidateId
                            ? "Change ballot"
                            : election.stage === "runoff"
                              ? "Cast runoff ballot"
                              : "Cast ballot"}
                      </button>
                    </div>
                    <p className="lr-meta">
                      {model.viewer?.ballotCandidateName
                        ? `Your current ballot: ${model.viewer.ballotCandidateName}. `
                        : ""}
                      One member, one vote. NPP members vote autonomously; human members cast their
                      own nomination and ballot.
                    </p>
                  </div>
                ) : (
                  <p className="lr-meta">
                    Balloting is closed or you are not eligible to vote in this round.
                  </p>
                )
              ) : null}
            </div>
          )}
        </div>
      ) : null}
      {isActive && !model.viewer ? (
        <p className="lr-meta">
          <Link href="/login" className="lr-link">
            Sign in
          </Link>{" "}
          as a seated Assembly member to stand for Speaker or cast a ballot.
        </p>
      ) : null}
    </div>
  );
}

export function SpeakerElectionPanel({ onSpeakerUpdated }: { onSpeakerUpdated?: () => void }) {
  const [model, setModel] = useState<SpeakerElectionReadModel | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/country/ter/legislature/speaker", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Request failed: ${res.status}`);
        return (await res.json()) as SpeakerElectionReadModel;
      })
      .then((data) => {
        if (cancelled) return;
        setModel(data);
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const onAction = async (body: Record<string, unknown>) => {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/country/ter/legislature/speaker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "The action could not be completed.");
      } else {
        setMessage(data.message ?? "Recorded.");
        setReloadKey((value) => value + 1);
        onSpeakerUpdated?.();
      }
    } catch {
      setError("The action could not be completed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const election = model?.activeElection ?? model?.latestCompletedElection ?? null;
  const active = !!model?.activeElection;

  return (
    <section className="lr-card lr-card-pad" aria-label="Speaker election and officeholder history">
      <div className="lr-row">
        <div>
          <h2 className="lr-section-title">Speaker of the National Assembly</h2>
          <p className="lr-meta mt-1">
            Article IV, Section 2: the seated Assembly elects its Speaker by a majority of votes
            cast, with a quorum of a majority of seats and a runoff if no candidate reaches a
            majority.
          </p>
        </div>
        {model?.activeElection ? (
          <span className="lr-status">{STAGE_LABEL[model.activeElection.stage]}</span>
        ) : null}
      </div>

      {status === "loading" ? (
        <div className="mt-4 space-y-2" aria-busy="true">
          <div className="lr-skeleton h-5 w-2/3" />
          <div className="lr-skeleton h-5 w-1/2" />
        </div>
      ) : status === "error" ? (
        <div className="lr-alert lr-alert-error mt-4">
          The Speaker record could not be loaded.{" "}
          <button
            type="button"
            className="lr-link font-semibold"
            onClick={() => {
              setStatus("loading");
              setReloadKey((value) => value + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : model ? (
        <>
          <div className="mt-4 rounded border border-[var(--lr-card-border)] px-3 py-2 text-sm">
            {model.currentSpeaker ? (
              <>
                <span className="font-semibold text-[var(--lr-ink-soft)]">
                  {model.currentSpeaker.sequentialId ? (
                    <Link
                      href={
                        model.currentSpeaker.isNPP
                          ? `/politicians/npp/${model.currentSpeaker.sequentialId}`
                          : `/character/${model.currentSpeaker.characterId}`
                      }
                      className="lr-link"
                    >
                      {model.currentSpeaker.characterName}
                    </Link>
                  ) : (
                    model.currentSpeaker.characterName
                  )}
                </span>{" "}
                <span className="text-[var(--lr-muted)]">
                  · {model.currentSpeaker.party ?? "Independent"}
                  {model.currentSpeaker.termEnd ? ` · term to ${model.currentSpeaker.termEnd}` : ""}
                </span>
              </>
            ) : (
              <span className="text-[var(--lr-muted)]">
                The chair is vacant. No Speaker holds scheduling authority until the Assembly
                completes an election.
              </span>
            )}
          </div>
          {message ? <div className="lr-alert mt-3">{message}</div> : null}
          {error ? (
            <div className="lr-alert lr-alert-error mt-3" role="alert">
              {error}
            </div>
          ) : null}
          {election ? (
            <>
              {!active ? <p className="lr-meta mt-3">Most recent Speaker election</p> : null}
              <ElectionDetail
                key={`${election.id}:${election.stage}`}
                election={election}
                model={model}
                onAction={active ? onAction : undefined}
                busy={busy}
              />
            </>
          ) : (
            <p className="lr-meta mt-3">
              No Speaker election is underway. Following a regular Assembly election, the newly
              seated Assembly elects a Speaker when its term begins on 1 June. A midterm vacancy,
              lost Assembly mandate, retirement, death or Acting-President suspension triggers a
              replacement election.
            </p>
          )}

          <details className="mt-4 border-t border-[var(--lr-divider)] pt-3">
            <summary className="cursor-pointer text-sm font-semibold text-[var(--lr-ink-soft)]">
              Historical Speakers and election record
            </summary>
            {model.history.speakers.length === 0 ? (
              <p className="lr-meta mt-2">No historical Speaker terms are recorded.</p>
            ) : (
              <div className="lr-table-wrap mt-2">
                <table className="lr-table">
                  <thead>
                    <tr>
                      <th scope="col">Speaker</th>
                      <th scope="col">Party</th>
                      <th scope="col">Term</th>
                      <th scope="col">Ended</th>
                    </tr>
                  </thead>
                  <tbody>
                    {model.history.speakers.map((speaker) => (
                      <tr key={speaker.officeId}>
                        <th scope="row">
                          {speaker.sequentialId ? (
                            <Link
                              href={
                                speaker.isNPP
                                  ? `/politicians/npp/${speaker.sequentialId}`
                                  : `/character/${speaker.sequentialId}`
                              }
                              className="lr-link"
                            >
                              {speaker.name}
                            </Link>
                          ) : (
                            speaker.name
                          )}
                          {speaker.current ? (
                            <span className="ml-2 text-xs font-normal text-[var(--lr-muted)]">
                              current
                            </span>
                          ) : null}
                        </th>
                        <td>{speaker.partyName}</td>
                        <td className="text-xs">
                          {speaker.termStart ?? "Opening session"}
                          {speaker.termEnd ? ` → ${speaker.termEnd}` : ""}
                        </td>
                        <td className="text-xs">
                          {speaker.current
                            ? "In office"
                            : (ENDED_REASON_LABEL[speaker.endedReason ?? ""] ??
                              speaker.endedReason ??
                              "Ended")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {model.history.elections.length > 0 ? (
              <ul className="mt-3 space-y-1 text-xs text-[var(--lr-muted)]">
                {model.history.elections.slice(0, 8).map((item) => (
                  <li key={item.id}>
                    Term {item.termCycle} · {REASON_LABEL[item.reason] ?? item.reason} · opened turn{" "}
                    {item.openedTurn} ·{" "}
                    {item.status === "completed"
                      ? `${item.winnerName ?? "Winner"} elected in ${item.rounds} round${item.rounds === 1 ? "" : "s"}`
                      : item.status === "active"
                        ? "in progress"
                        : `voided (${item.status})`}
                  </li>
                ))}
              </ul>
            ) : null}
          </details>
        </>
      ) : null}
    </section>
  );
}
