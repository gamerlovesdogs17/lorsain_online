"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import type {
  ProvincialMotionView,
  ResolvedProvincialDelegate,
} from "@/lib/countries/ter/provincialAssemblyRead";

const KIND_LABELS: Record<string, string> = {
  priority: "Provincial priority",
  petition: "Petition",
  intergovernmental_request: "Intergovernmental request",
  constitutional_memorial: "Constitutional memorial",
  leadership: "Presiding officer election",
};

const VOTE_LABELS: Record<string, string> = {
  for: "For",
  against: "Against",
  abstain: "Abstain",
};

function TallyBar({ motion }: { motion: ProvincialMotionView }) {
  const total = motion.totals.yesWeight + motion.totals.noWeight + motion.totals.abstainWeight;
  if (total <= 0) {
    return (
      <div className="h-2 w-full rounded-full bg-[var(--lr-surface-muted)]" aria-hidden="true" />
    );
  }
  return (
    <div
      className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--lr-surface-muted)]"
      aria-hidden="true"
    >
      <span
        style={{
          width: `${(motion.totals.yesWeight / total) * 100}%`,
          background: "var(--lr-positive)",
        }}
      />
      <span
        style={{
          width: `${(motion.totals.noWeight / total) * 100}%`,
          background: "var(--lr-negative)",
        }}
      />
      <span
        style={{
          width: `${(motion.totals.abstainWeight / total) * 100}%`,
          background: "var(--lr-muted)",
        }}
      />
    </div>
  );
}

function BallotRecord({ motion }: { motion: ProvincialMotionView }) {
  if (motion.ballots.length === 0) {
    return <p className="mt-2 text-xs text-[var(--lr-muted)]">No ballots have been cast yet.</p>;
  }
  return (
    <div className="lr-table-wrap mt-3">
      <table className="lr-table">
        <thead>
          <tr>
            <th scope="col">Delegate</th>
            <th scope="col">Party</th>
            <th scope="col" className="text-right">
              Weight
            </th>
            <th scope="col">Vote</th>
          </tr>
        </thead>
        <tbody>
          {motion.ballots.map((ballot) => (
            <tr key={`${ballot.organizationId}:${ballot.identity}`}>
              <td className="font-medium">{ballot.name}</td>
              <td>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full"
                    style={{ background: ballot.partyColor }}
                  />
                  {ballot.partyName}
                </span>
              </td>
              <td className="text-right tabular-nums">{formatLorsainNumber(ballot.weight)}</td>
              <td>{VOTE_LABELS[ballot.vote] ?? ballot.vote}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ProvinceAssemblyWorkbench({
  provinceId,
  provinceName,
  turn,
  openMotions,
  decidedMotions,
  delegates,
  playerDelegate,
  signedIn,
}: {
  provinceId: string;
  provinceName: string;
  turn: number;
  openMotions: ProvincialMotionView[];
  decidedMotions: ProvincialMotionView[];
  delegates: ResolvedProvincialDelegate[];
  playerDelegate: { provinceId: string; organizationId: string; identity: string } | null;
  signedIn: boolean;
}) {
  const router = useRouter();
  const [kind, setKind] = useState("priority");
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [candidateIdentity, setCandidateIdentity] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const seatedDelegates = delegates.filter((row) => row.seated && row.identity);
  const isDelegateHere = playerDelegate?.provinceId === provinceId;

  async function post(
    key: string,
    body: Record<string, unknown>,
    success: string,
    reset?: () => void
  ) {
    setBusy(key);
    setNotice(null);
    try {
      const res = await fetch("/api/country/ter/provinces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(payload.error ?? `Request failed (${res.status})`);
      setNotice({ tone: "success", text: success });
      reset?.();
      router.refresh();
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "The provincial action failed.",
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      {notice ? (
        <div
          className={`lr-alert ${notice.tone === "error" ? "lr-alert-error" : "lr-alert-success"}`}
          role="status"
        >
          {notice.text}
        </div>
      ) : null}

      <section className="lr-card lr-card-pad" aria-label="Open motions">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="lr-section-title">Open motions</h2>
            <p className="lr-meta mt-1">
              Ballots are weighted by party organization units and close on the turn shown.
            </p>
          </div>
          <span className="lr-status shrink-0">{openMotions.length} open</span>
        </div>
        {openMotions.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--lr-muted)]">
            No provincial motion is open in {provinceName}.
          </p>
        ) : (
          <div className="mt-3 grid gap-4">
            {openMotions.map((motion) => {
              const playerBallot = playerDelegate
                ? motion.ballots.find((ballot) => ballot.identity === playerDelegate.identity)
                : null;
              return (
                <article
                  key={motion.id}
                  className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="lr-label">
                        {KIND_LABELS[motion.kind] ?? motion.kind} · sponsored by{" "}
                        {motion.sponsorName}
                      </p>
                      <h3 className="mt-1 text-lg font-semibold leading-snug">{motion.title}</h3>
                      <p className="mt-1 text-sm text-[var(--lr-ink-muted)]">{motion.subject}</p>
                      {motion.candidateName ? (
                        <p className="mt-1 text-xs text-[var(--lr-muted)]">
                          Candidate for presiding officer: {motion.candidateName}
                        </p>
                      ) : null}
                    </div>
                    <span className="lr-status lr-status-accent shrink-0">
                      Closes turn {motion.closesTurn}
                    </span>
                  </div>

                  <div className="mt-3">
                    <TallyBar motion={motion} />
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-[var(--lr-muted)]">
                      <span>For {formatLorsainNumber(motion.totals.yesWeight)}</span>
                      <span>Against {formatLorsainNumber(motion.totals.noWeight)}</span>
                      <span>Abstain {formatLorsainNumber(motion.totals.abstainWeight)}</span>
                      <span>
                        {motion.ballots.length} of {seatedDelegates.length} delegates voting
                      </span>
                    </div>
                  </div>

                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm font-semibold text-[var(--lr-accent-ink)]">
                      Ballot record ({motion.ballots.length})
                    </summary>
                    <BallotRecord motion={motion} />
                  </details>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {isDelegateHere && playerDelegate && !playerBallot
                      ? (["for", "against", "abstain"] as const).map((vote) => (
                          <button
                            key={vote}
                            type="button"
                            className="lr-btn lr-btn-sm"
                            disabled={busy !== null}
                            onClick={() =>
                              void post(
                                `vote-${motion.id}-${vote}`,
                                {
                                  action: "cast_ballot",
                                  motionId: motion.id,
                                  organizationId: playerDelegate.organizationId,
                                  vote,
                                },
                                "Your provincial ballot was recorded."
                              )
                            }
                          >
                            Vote {VOTE_LABELS[vote].toLowerCase()}
                          </button>
                        ))
                      : null}
                    {playerBallot ? (
                      <span className="text-xs text-[var(--lr-muted)]">
                        Your ballot: {VOTE_LABELS[playerBallot.vote] ?? playerBallot.vote}
                      </span>
                    ) : null}
                    {signedIn && turn >= motion.closesTurn ? (
                      <button
                        type="button"
                        className="lr-btn lr-btn-sm lr-btn-primary"
                        disabled={busy !== null}
                        onClick={() =>
                          void post(
                            `resolve-${motion.id}`,
                            { action: "resolve_motion", motionId: motion.id },
                            "The provincial motion was resolved."
                          )
                        }
                      >
                        Resolve at close
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="lr-card lr-card-pad" aria-label="Open a provincial motion">
        <h2 className="lr-section-title">Open a provincial motion</h2>
        {!signedIn ? (
          <p className="mt-2 text-sm text-[var(--lr-muted)]">
            <Link href="/login" className="lr-link">
              Sign in
            </Link>{" "}
            as a seated delegate to sponsor a motion or vote.
          </p>
        ) : !isDelegateHere ? (
          <p className="mt-2 text-sm text-[var(--lr-muted)]">
            Only a seated delegate of {provinceName} may sponsor a motion here. A resident party
            member of a provincial party organization is seated as that organization&apos;s delegate
            when the assembly is composed.
          </p>
        ) : (
          <form
            className="mt-3 grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void post(
                "open_motion",
                {
                  action: "open_motion",
                  provinceId,
                  title,
                  subject,
                  kind,
                  ...(kind === "leadership" && candidateIdentity ? { candidateIdentity } : {}),
                },
                "The provincial motion was opened.",
                () => {
                  setTitle("");
                  setSubject("");
                  setCandidateIdentity("");
                }
              );
            }}
          >
            <label className="text-sm">
              <span className="block font-medium">Motion type</span>
              <select
                className="lr-select mt-1 w-full"
                value={kind}
                onChange={(event) => setKind(event.target.value)}
              >
                <option value="priority">Provincial priority</option>
                <option value="petition">Petition</option>
                <option value="intergovernmental_request">Intergovernmental request</option>
                <option value="constitutional_memorial">Constitutional memorial</option>
                <option value="leadership">Presiding officer</option>
              </select>
            </label>
            {kind === "leadership" ? (
              <label className="text-sm">
                <span className="block font-medium">Candidate delegate</span>
                <select
                  className="lr-select mt-1 w-full"
                  required
                  value={candidateIdentity}
                  onChange={(event) => setCandidateIdentity(event.target.value)}
                >
                  <option value="">Select a seated delegate</option>
                  {seatedDelegates.map((delegate) => (
                    <option key={delegate.identity!} value={delegate.identity!}>
                      {delegate.name} ({delegate.partyName})
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="text-sm sm:col-span-2">
              <span className="block font-medium">Title</span>
              <input
                className="lr-input mt-1 w-full"
                required
                minLength={4}
                maxLength={160}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="text-sm sm:col-span-2">
              <span className="block font-medium">Subject</span>
              <input
                className="lr-input mt-1 w-full"
                required
                minLength={4}
                maxLength={240}
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
              />
            </label>
            <div className="sm:col-span-2">
              <button className="lr-btn lr-btn-primary" disabled={busy !== null} type="submit">
                {busy === "open_motion" ? "Opening..." : "Open motion"}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="lr-card lr-card-pad" aria-label="Decided motions">
        <h2 className="lr-section-title">Voting record</h2>
        <p className="lr-meta mt-1">Decided motions in {provinceName}.</p>
        {decidedMotions.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--lr-muted)]">
            No provincial motion has been decided in this province yet.
          </p>
        ) : (
          <div className="mt-3 grid gap-3">
            {decidedMotions.map((motion) => (
              <article
                key={motion.id}
                className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="lr-label">
                      {KIND_LABELS[motion.kind] ?? motion.kind} ·{" "}
                      {motion.resolvedTurn ? `Turn ${motion.resolvedTurn}` : "Resolved"}
                    </p>
                    <h3 className="mt-1 font-semibold leading-snug">{motion.title}</h3>
                    <p className="mt-0.5 text-xs text-[var(--lr-ink-muted)]">{motion.subject}</p>
                  </div>
                  <span
                    className={`lr-status shrink-0 ${
                      motion.status === "adopted" ? "lr-status-accent" : "lr-status-warning"
                    }`}
                  >
                    {motion.status === "adopted" ? "Adopted" : "Rejected"}
                  </span>
                </div>
                <p className="mt-2 text-xs tabular-nums text-[var(--lr-muted)]">
                  For {formatLorsainNumber(motion.outcome?.yesWeight ?? motion.totals.yesWeight)} ·
                  Against {formatLorsainNumber(motion.outcome?.noWeight ?? motion.totals.noWeight)}{" "}
                  · Abstain{" "}
                  {formatLorsainNumber(
                    motion.outcome?.abstainWeight ?? motion.totals.abstainWeight
                  )}
                  {motion.outcome
                    ? motion.outcome.quorumMet
                      ? " · Quorum met"
                      : " · Quorum not met"
                    : ""}
                </p>
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-semibold text-[var(--lr-accent-ink)]">
                    Ballot record ({motion.ballots.length})
                  </summary>
                  <BallotRecord motion={motion} />
                </details>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
