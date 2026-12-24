"use client";

import { useState } from "react";
import type { TerenaCensureChoice, TerenaCensureStatus } from "@/lib/db/types/terenaCensure";
import type {
  TerenaCensureMotionRead,
  TerenaCensureReadModel,
} from "@/lib/countries/ter/executive/censure/read";

const API = "/api/country/ter/executive?resource=censure";

const STATUS_LABEL: Record<TerenaCensureStatus, string> = {
  debating: "Debate open",
  voting: "Voting open",
  passed: "Censured and removed",
  failed: "Motion rejected",
  cancelled: "Motion cancelled",
};

const CHOICE_LABEL: Record<TerenaCensureChoice, string> = {
  censure: "Censure",
  oppose: "Oppose",
  abstain: "Abstain",
};

function TallyBlock({
  tally,
  currentTurn,
}: {
  tally: TerenaCensureMotionRead["tally"];
  currentTurn: number;
}) {
  const pct = tally.totalSeats > 0 ? Math.round((tally.seatsFor / tally.totalSeats) * 100) : 0;
  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div className="lr-kv">
          <dt>For censure</dt>
          <dd>
            {tally.seatsFor} seats
            {tally.ballotsFor ? ` · ${tally.ballotsFor} ballots` : ""}
          </dd>
        </div>
        <div className="lr-kv">
          <dt>Against</dt>
          <dd>
            {tally.seatsAgainst} seats
            {tally.ballotsAgainst ? ` · ${tally.ballotsAgainst} ballots` : ""}
          </dd>
        </div>
        <div className="lr-kv">
          <dt>Abstaining</dt>
          <dd>
            {tally.seatsAbstain} seats
            {tally.ballotsAbstain ? ` · ${tally.ballotsAbstain} ballots` : ""}
          </dd>
        </div>
        <div className="lr-kv">
          <dt>Not voting</dt>
          <dd>{tally.seatsNotVoting} seats</dd>
        </div>
      </div>
      <div
        className="mt-2 h-2 w-full overflow-hidden rounded bg-[var(--lr-divider)]"
        role="img"
        aria-label={`${tally.seatsFor} of ${tally.totalSeats} seats support censure; ${tally.seatsRequired} required`}
      >
        <div
          className="h-full bg-[var(--lr-accent,#b08d3f)]"
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
      <p className="lr-meta mt-1">
        {tally.seatsFor} of {tally.totalSeats} seats support censure. {tally.seatsRequired} seats
        are required at 55 percent.
        {tally.votesCast === 0 ? ` No votes are recorded as of turn ${currentTurn}.` : ""}
      </p>
    </div>
  );
}

function MotionCard({
  motion,
  model,
  busy,
  onVote,
}: {
  motion: TerenaCensureMotionRead;
  model: TerenaCensureReadModel;
  busy: boolean;
  onVote: (motionId: string, choice: TerenaCensureChoice) => Promise<void>;
}) {
  const votingOpen =
    model.viewer.canVote &&
    motion.status === "voting" &&
    model.currentTurn >= motion.votingStartsTurn &&
    model.currentTurn < motion.votingEndsTurn;
  return (
    <article className="rounded border border-[var(--lr-card-border)] p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="lr-status">{STATUS_LABEL[motion.status] ?? motion.status}</span>
        <span className="lr-meta">
          {motion.target.positionName} · {motion.target.holderName}
          {motion.target.partyName ? ` · ${motion.target.partyName}` : ""}
        </span>
      </div>
      <p className="mt-2 text-sm">
        Filed by {motion.filedByName}
        {motion.filedByPartyName ? ` (${motion.filedByPartyName})` : ""} on turn {motion.filedTurn}.
        {motion.status === "debating"
          ? ` Debate closes on turn ${motion.debateEndsTurn}. Voting opens on turn ${motion.votingStartsTurn} and closes on turn ${motion.votingEndsTurn}.`
          : null}
        {motion.status === "voting" ? ` Voting closes on turn ${motion.votingEndsTurn}.` : null}
      </p>
      {motion.statement ? (
        <p className="mt-2 text-sm text-[var(--lr-ink-soft)]">{motion.statement}</p>
      ) : null}
      <TallyBlock tally={motion.tally} currentTurn={model.currentTurn} />
      {votingOpen && !motion.viewerVote ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {(["censure", "oppose", "abstain"] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              disabled={busy}
              onClick={() => onVote(motion.id, choice)}
              className="rounded border border-[var(--lr-card-border)] px-3 py-1 text-sm hover:border-[var(--lr-accent,#b08d3f)] disabled:opacity-50"
            >
              {choice === "censure"
                ? "Vote for censure"
                : choice === "oppose"
                  ? "Vote against"
                  : "Abstain"}
            </button>
          ))}
        </div>
      ) : null}
      {motion.viewerVote ? (
        <p className="lr-meta mt-3">Your recorded vote: {CHOICE_LABEL[motion.viewerVote]}.</p>
      ) : null}
      {motion.votes.length > 0 ? (
        <details className="mt-3 border-t border-[var(--lr-divider)] pt-2">
          <summary className="cursor-pointer text-sm font-semibold text-[var(--lr-ink-soft)]">
            Recorded votes ({motion.votes.length})
          </summary>
          <ul className="mt-2 space-y-1 text-xs text-[var(--lr-muted)]">
            {motion.votes.map((vote) => (
              <li key={vote.identity}>
                {vote.voterName}
                {vote.partyName ? ` (${vote.partyName})` : ""}: {CHOICE_LABEL[vote.choice]} ·{" "}
                {vote.seats} seat{vote.seats === 1 ? "" : "s"}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </article>
  );
}

export function CensureClient({
  initialModel,
  embedded = false,
}: {
  initialModel: TerenaCensureReadModel | null;
  embedded?: boolean;
}) {
  const [model, setModel] = useState<TerenaCensureReadModel | null>(initialModel);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [positionId, setPositionId] = useState("");
  const [statement, setStatement] = useState("");

  const refresh = async () => {
    const res = await fetch(API, { cache: "no-store" });
    if (res.ok) setModel((await res.json()) as TerenaCensureReadModel);
  };

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) {
        setError(
          typeof data.error === "string" ? data.error : "The action could not be completed."
        );
      } else {
        setMessage(typeof data.message === "string" ? data.message : "Action recorded.");
        if (body.action === "file") {
          setPositionId("");
          setStatement("");
        }
      }
      await refresh();
    } catch {
      setError("The action could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  if (!model) {
    return (
      <section>
        <h1 className="text-2xl font-semibold">Ministerial censure</h1>
        <p className="lr-alert lr-alert-error mt-4" role="alert">
          The censure record could not be loaded. Please try again shortly.
        </p>
      </section>
    );
  }

  const fileableSeats = model.cabinet.filter(
    (seat) => !seat.vacant && !seat.openMotionId && !!seat.cabinetMemberId
  );
  return (
    <section className="space-y-6" aria-live="polite">
      {embedded ? null : (
        <header>
          <p className="lr-kicker">National Assembly · Executive accountability</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Ministerial censure</h1>
          <p className="lr-lede mt-2 max-w-3xl text-sm text-[var(--lr-muted)]">
            The Assembly can remove an individual minister when a censure motion reaches 55 percent
            of all seated Assembly seats. Any seated member with active duties may file a motion.
            After a short debate, every member may vote; members who abstain or do not vote count
            against removal. The seat becomes vacant after removal and the President appoints a
            replacement.
          </p>
          <p className="lr-meta mt-2">Current turn {model.currentTurn}</p>
        </header>
      )}

      {message ? <div className="lr-alert">{message}</div> : null}
      {error ? (
        <div className="lr-alert lr-alert-error" role="alert">
          {error}
        </div>
      ) : null}

      <section aria-labelledby="censure-active-heading">
        <h2 id="censure-active-heading" className="text-lg font-semibold">
          Motions before the Assembly
        </h2>
        {model.activeMotions.length === 0 ? (
          <p className="lr-meta mt-2">No censure motion is currently before the Assembly.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {model.activeMotions.map((motion) => (
              <MotionCard
                key={motion.id}
                motion={motion}
                model={model}
                busy={busy}
                onVote={(motionId, choice) => act({ action: "vote", motionId, choice })}
              />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="censure-file-heading">
        <h2 id="censure-file-heading" className="text-lg font-semibold">
          File a censure motion
        </h2>
        {!model.viewer.canFile ? (
          <p className="lr-meta mt-2">
            Only seated Assembly members with active duties can file a censure motion or vote.
          </p>
        ) : (
          <form
            className="mt-3 max-w-2xl space-y-3 rounded border border-[var(--lr-card-border)] p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void act({ action: "file", positionId, statement: statement.trim() || undefined });
            }}
          >
            <p className="text-sm">
              You are seated for {model.viewer.name ?? "your character"}
              {model.viewer.partyName ? ` (${model.viewer.partyName})` : ""} with{" "}
              {model.viewer.seatsHeld} seat{model.viewer.seatsHeld === 1 ? "" : "s"}.
            </p>
            <label className="block text-sm">
              <span className="font-semibold">Ministerial office</span>
              <select
                className="mt-1 w-full rounded border border-[var(--lr-card-border)] bg-transparent px-2 py-1"
                value={positionId}
                onChange={(event) => setPositionId(event.target.value)}
                required
              >
                <option value="">Choose a minister</option>
                {fileableSeats.map((seat) => (
                  <option key={seat.positionId} value={seat.positionId}>
                    {seat.positionName} · {seat.holderName}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="font-semibold">Statement (optional, up to 500 characters)</span>
              <textarea
                className="mt-1 min-h-20 w-full rounded border border-[var(--lr-card-border)] bg-transparent px-2 py-1"
                maxLength={500}
                value={statement}
                onChange={(event) => setStatement(event.target.value)}
              />
            </label>
            <button
              type="submit"
              disabled={busy || !positionId}
              className="rounded border border-[var(--lr-card-border)] px-3 py-1 text-sm hover:border-[var(--lr-accent,#b08d3f)] disabled:opacity-50"
            >
              File censure motion
            </button>
          </form>
        )}
      </section>

      <section aria-labelledby="censure-cabinet-heading">
        <h2 id="censure-cabinet-heading" className="text-lg font-semibold">
          Cabinet seats
        </h2>
        <div className="lr-table-wrap mt-3">
          <table className="lr-table">
            <thead>
              <tr>
                <th scope="col">Office</th>
                <th scope="col">Minister</th>
                <th scope="col">Party</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {model.cabinet.map((seat) => (
                <tr key={seat.positionId}>
                  <th scope="row">{seat.positionName}</th>
                  <td>{seat.vacant ? "Vacant" : seat.holderName}</td>
                  <td>{seat.vacant ? "None" : (seat.partyName ?? "Independent")}</td>
                  <td className="text-xs">
                    {seat.openMotionId
                      ? "Censure motion pending"
                      : seat.vacant
                        ? "Awaiting presidential appointment"
                        : "In office"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="censure-history-heading">
        <h2 id="censure-history-heading" className="text-lg font-semibold">
          Censure record
        </h2>
        {model.history.length === 0 ? (
          <p className="lr-meta mt-2">No censure motion has been decided yet.</p>
        ) : (
          <div className="lr-table-wrap mt-3">
            <table className="lr-table">
              <thead>
                <tr>
                  <th scope="col">Turn</th>
                  <th scope="col">Office</th>
                  <th scope="col">Minister</th>
                  <th scope="col">Outcome</th>
                  <th scope="col">Vote</th>
                </tr>
              </thead>
              <tbody>
                {model.history.map((motion) => (
                  <tr key={motion.id}>
                    <td>{motion.resolvedTurn ?? motion.filedTurn}</td>
                    <th scope="row">{motion.target.positionName}</th>
                    <td>{motion.target.holderName}</td>
                    <td>
                      {motion.status === "passed"
                        ? "Removed"
                        : motion.status === "failed"
                          ? "Retained"
                          : motion.cancelReason === "office-vacant"
                            ? "Cancelled, office vacant"
                            : motion.cancelReason === "holder-changed"
                              ? "Cancelled, holder changed"
                              : "Cancelled"}
                    </td>
                    <td className="text-xs">
                      {motion.tally.seatsFor} for, {motion.tally.seatsAgainst} against,{" "}
                      {motion.tally.seatsAbstain} abstaining ({motion.tally.seatsRequired} of{" "}
                      {motion.tally.totalSeats} required)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
