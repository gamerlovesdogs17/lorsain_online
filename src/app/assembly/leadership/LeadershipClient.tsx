"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { bypassNextImageOptimization } from "@/lib/images/bypassImageOptimization";
import type {
  ContestView,
  LeaderView,
  TerenaLeadershipReadModel,
} from "@/lib/countries/ter/legislature/leadership/read";

const REASON_LABELS: Record<string, string> = {
  initial: "Opening Assembly",
  new_term: "New Assembly term",
  vacancy: "Office vacancy",
  challenge: "Midterm challenge",
  succession: "Succession",
};

const ENDED_REASON_LABELS: Record<string, string> = {
  lost_mandate: "Lost the Assembly mandate",
  party_changed: "Changed party",
  resigned: "Resigned",
  replaced: "Replaced by election",
  election_voided: "Election voided",
};

function Portrait({ person, size = "md" }: { person: LeaderView; size?: "sm" | "md" }) {
  const initials = person.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  const dimensions = size === "sm" ? "h-9 w-9" : "h-12 w-12";
  return person.avatarUrl ? (
    <Image
      src={person.avatarUrl}
      alt={`Portrait of ${person.name}`}
      width={size === "sm" ? 36 : 48}
      height={size === "sm" ? 36 : 48}
      unoptimized={bypassNextImageOptimization(person.avatarUrl)}
      className={`${dimensions} shrink-0 rounded-full border border-[var(--lr-card-border)] object-cover`}
    />
  ) : (
    <span
      aria-hidden
      className={`${dimensions} flex shrink-0 items-center justify-center rounded-full border border-[var(--lr-card-border)] bg-[var(--lr-surface-muted)] text-xs font-semibold text-[var(--lr-muted)]`}
    >
      {initials || "?"}
    </span>
  );
}

function OfficeCard({
  office,
  leader,
}: {
  office: "floorLeader" | "whip";
  leader: LeaderView | null;
}) {
  const label = office === "floorLeader" ? "Floor Leader" : "Whip";
  return (
    <div className="min-w-0 flex-1 rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] bg-[var(--lr-surface)] p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--lr-muted)]">
        {label}
      </p>
      {leader ? (
        <div className="mt-2 flex items-center gap-3">
          <Link
            href={leader.profileHref}
            aria-label={`Open ${leader.name}'s profile`}
            className="shrink-0"
          >
            <Portrait person={leader} />
          </Link>
          <div className="min-w-0">
            <Link href={leader.profileHref} className="lr-link block truncate font-semibold">
              {leader.name}
            </Link>
            <p className="text-xs text-[var(--lr-muted)]">
              {leader.partyName} · since turn {leader.electedTurn}
            </p>
            <p className="text-xs text-[var(--lr-muted)]">
              {leader.source === "canonical_opening"
                ? "Opening officeholder"
                : "Elected by delegation"}
            </p>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-sm text-[var(--lr-muted)]">
          Office vacant. A delegation election will fill it.
        </p>
      )}
    </div>
  );
}

export function LeadershipClient({
  model,
  electionsOnly = false,
}: {
  model: TerenaLeadershipReadModel;
  electionsOnly?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function post(payload: Record<string, unknown>, key: string) {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/country/ter/legislature/leadership", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        setError(data.error ?? "The action could not be completed.");
        return;
      }
      setMessage(data.message ?? "Done.");
      router.refresh();
    } catch {
      setError("The action could not be completed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {error ? (
        <p
          className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] bg-[var(--lr-surface-muted)] px-3 py-2 text-sm text-[var(--lr-text)]"
          role="alert"
        >
          {error}
        </p>
      ) : null}
      {message ? (
        <p
          className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] bg-[var(--lr-surface-muted)] px-3 py-2 text-sm text-[var(--lr-text)]"
          role="status"
        >
          {message}
        </p>
      ) : null}

      {(electionsOnly ? model.parties.filter((party) => party.contests.length > 0) : model.parties)
        .length === 0 ? (
        <p className="text-sm text-[var(--lr-muted)]">
          {electionsOnly
            ? "No Assembly leadership contests are open."
            : "No seated parties are recorded."}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {(electionsOnly
            ? model.parties.filter((party) => party.contests.length > 0)
            : model.parties
          ).map((party) => (
            <section
              key={party.party}
              className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] bg-[var(--lr-surface)] p-4"
            >
              <header className="flex items-center justify-between gap-3 border-b border-[var(--lr-divider)] pb-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: party.partyColor }}
                  />
                  <h2 className="truncate text-base font-semibold">{party.partyName}</h2>
                </div>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-[var(--lr-muted)]">
                  {party.seats} {party.seats === 1 ? "seat" : "seats"}
                </span>
              </header>
              {!electionsOnly ? (
                <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                  <OfficeCard office="floorLeader" leader={party.floorLeader} />
                  <OfficeCard office="whip" leader={party.whip} />
                </div>
              ) : null}
              {party.contests.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {party.contests.map((contest) => (
                    <ContestCard
                      key={contest.electionId}
                      contest={contest}
                      viewerIdentity={model.viewer.identity}
                      viewerParty={model.viewer.party}
                      busy={busy}
                      onAction={post}
                    />
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-xs text-[var(--lr-muted)]">
                  No leadership contests are open.
                </p>
              )}
            </section>
          ))}
        </div>
      )}

      {model.recentElections.length > 0 ? (
        <section>
          <h2 className="text-lg font-semibold">Recent leadership elections</h2>
          <ul className="mt-2 space-y-2">
            {model.recentElections.map((contest) => (
              <li
                key={contest.electionId}
                className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] bg-[var(--lr-surface)] px-3 py-2 text-sm"
              >
                <span className="font-medium">{contest.partyName}</span> · {contest.officeLabel} ·{" "}
                {contest.status === "completed"
                  ? `${contest.winnerName ?? "Winner recorded"} elected at turn ${contest.completedTurn}`
                  : "Election cancelled"}{" "}
                <span className="text-[var(--lr-muted)]">
                  ({REASON_LABELS[contest.reason] ?? contest.reason})
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!electionsOnly && model.history.length > 0 ? (
        <section>
          <h2 className="text-lg font-semibold">Historical officeholders</h2>
          <div className="mt-2 overflow-x-auto rounded-[var(--lr-radius)] border border-[var(--lr-card-border)]">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[var(--lr-surface-muted)] text-xs uppercase tracking-wide text-[var(--lr-muted)]">
                <tr>
                  <th className="px-3 py-2">Office</th>
                  <th className="px-3 py-2">Holder</th>
                  <th className="px-3 py-2">Party</th>
                  <th className="px-3 py-2">Term</th>
                  <th className="px-3 py-2">Ended</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--lr-divider)]">
                {model.history.map((term) => (
                  <tr key={term.termId}>
                    <td className="px-3 py-2">{term.officeLabel}</td>
                    <td className="px-3 py-2">
                      {term.profileHref ? (
                        <Link href={term.profileHref} className="lr-link">
                          {term.holderName}
                        </Link>
                      ) : (
                        term.holderName
                      )}
                    </td>
                    <td className="px-3 py-2">{term.partyName}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {term.electedTurn} to {term.endedTurn ?? "present"}
                    </td>
                    <td className="px-3 py-2">
                      {term.endedReason
                        ? (ENDED_REASON_LABELS[term.endedReason] ?? term.endedReason)
                        : "Sitting"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function ContestCard({
  contest,
  viewerIdentity,
  viewerParty,
  busy,
  onAction,
}: {
  contest: ContestView;
  viewerIdentity: string | null;
  viewerParty: string | null;
  busy: string | null;
  onAction: (payload: Record<string, unknown>, key: string) => Promise<void>;
}) {
  const viewerCandidate = contest.candidates.find((candidate) => candidate.isViewer);
  const viewerSeatedInParty = viewerIdentity != null && viewerParty === contest.party;
  return (
    <div className="rounded-[var(--lr-radius)] border border-amber-300/70 bg-amber-50/60 p-3 text-sm dark:bg-amber-950/20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {contest.officeLabel} contest · {REASON_LABELS[contest.reason] ?? contest.reason}
        </p>
        <span className="text-xs font-medium text-[var(--lr-muted)]">
          {contest.status === "nominating"
            ? `Nominations close at turn ${contest.nominationEndsTurn}`
            : `Round ${contest.round} voting ends at turn ${contest.roundEndsTurn}`}
        </span>
      </div>
      <ul className="mt-2 space-y-1">
        {contest.candidates.map((candidate) => (
          <li key={candidate.id} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2">
              <Link href={candidate.profileHref} className="lr-link truncate">
                {candidate.name}
              </Link>
              <span className="text-xs text-[var(--lr-muted)]">
                {candidate.isNPP ? "NPC" : "Player"}
                {candidate.nominatedBy === "self" ? " · self-nominated" : ""}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {contest.status === "voting" ? (
                <span className="text-xs tabular-nums text-[var(--lr-muted)]">
                  {candidate.votes} {candidate.votes === 1 ? "vote" : "votes"}
                </span>
              ) : null}
              {contest.status === "voting" &&
              viewerSeatedInParty &&
              !viewerCandidate &&
              viewerIdentity != null &&
              !contest.viewerHasVoted ? (
                <button
                  type="button"
                  className="lr-btn lr-btn-sm"
                  disabled={busy != null}
                  onClick={() =>
                    onAction(
                      {
                        action: "vote",
                        electionId: contest.electionId,
                        candidateId: candidate.id,
                      },
                      `vote:${candidate.id}`
                    )
                  }
                >
                  {busy === `vote:${candidate.id}` ? "Saving..." : "Vote"}
                </button>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {contest.status === "voting" && contest.viewerHasVoted ? (
        <p className="mt-2 text-xs text-[var(--lr-muted)]">
          Your ballot is recorded. {contest.ballotsCast} of {contest.delegationSeats} members have
          voted.
        </p>
      ) : null}
      {contest.status === "voting" && !viewerSeatedInParty ? (
        <p className="mt-2 text-xs text-[var(--lr-muted)]">
          {contest.ballotsCast} of {contest.delegationSeats} delegation members have voted.
        </p>
      ) : null}
      {contest.status === "nominating" && viewerSeatedInParty && viewerIdentity != null ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {!viewerCandidate ? (
            <button
              type="button"
              className="lr-btn lr-btn-sm"
              disabled={busy != null}
              onClick={() =>
                onAction(
                  { action: "nominate", office: contest.office },
                  `nominate:${contest.office}`
                )
              }
            >
              {busy === `nominate:${contest.office}`
                ? "Saving..."
                : `Stand for ${contest.officeLabel}`}
            </button>
          ) : (
            <button
              type="button"
              className="lr-btn lr-btn-sm"
              disabled={busy != null}
              onClick={() =>
                onAction(
                  { action: "withdraw", office: contest.office },
                  `withdraw:${contest.office}`
                )
              }
            >
              {busy === `withdraw:${contest.office}` ? "Saving..." : "Withdraw candidacy"}
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
