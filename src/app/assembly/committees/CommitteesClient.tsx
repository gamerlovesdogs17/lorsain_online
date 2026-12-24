"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { PortraitNoticeLink } from "@/components/portraits/PortraitNoticeLink";
import { displayDomesticCurrencyText } from "@/lib/currency/lorsainCurrency";
import { resolveTerenaConstituencyName } from "@/lib/countries/ter/constituencyNames";
import type {
  TerenaCommitteesReadModel,
  TerenaCommitteeView,
} from "@/lib/countries/ter/legislature/committees/read";
import {
  TERENA_COMMITTEE_OVERSIGHT_TARGETS,
  TERENA_COMMITTEE_RECOMMENDATION_LABEL,
  type TerenaCommitteeRecommendation,
} from "@/lib/countries/ter/legislature/committees/rules";

function memberLabel(
  member: { name: string; sequentialId?: number | null; isNPP?: boolean },
  className = "lr-link"
) {
  if (!member.sequentialId) return <span>{member.name}</span>;
  return (
    <Link
      href={
        member.isNPP
          ? `/politicians/npp/${member.sequentialId}`
          : `/character/${member.sequentialId}`
      }
      className={className}
    >
      {member.name}
    </Link>
  );
}

function CommitteeCard({
  committee,
  model,
  busy,
  onAction,
}: {
  committee: TerenaCommitteeView;
  model: TerenaCommitteesReadModel;
  busy: boolean;
  onAction: (body: Record<string, unknown>) => Promise<void>;
}) {
  const isMember = model.viewer.committees.includes(committee.id);
  const openBills = model.openBills.filter(
    (bill) => bill.committeeId === committee.id || bill.committeeId === null
  );
  const [billId, setBillId] = useState(openBills[0]?.id ?? "");
  const [recommendation, setRecommendation] =
    useState<TerenaCommitteeRecommendation>("recommend_pass");
  const [note, setNote] = useState("");
  const [amendmentTitle, setAmendmentTitle] = useState("");
  const [amendmentText, setAmendmentText] = useState("");
  const [question, setQuestion] = useState("");
  const [targetOffice, setTargetOffice] = useState(
    TERENA_COMMITTEE_OVERSIGHT_TARGETS[committee.id]
  );
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [appointId, setAppointId] = useState("");
  const election = committee.chairElection;
  const ledParties = model.viewer.floorLeaderParties;
  const isFloorLeaderHere = ledParties.length > 0;
  const ownPartyMembers = committee.members.filter((member) => ledParties.includes(member.party));
  const appointable = model.eligibleMembers.filter(
    (member) =>
      ledParties.includes(member.party) &&
      !committee.members.some((row) => row.memberId === member.memberId)
  );
  const pendingLeaderRequests = committee.assignmentRequests.filter(
    (request) => request.status === "pending" && ledParties.includes(request.party)
  );
  const canRequest = model.viewer.seatedMember && !isMember && model.viewer.committees.length < 2;

  const submitReview = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!billId) return;
    await onAction({
      action: "review",
      committeeId: committee.id,
      billId,
      recommendation,
      note,
      ...(recommendation === "recommend_amend" ? { amendmentTitle, amendmentText } : {}),
    });
    setNote("");
    setAmendmentTitle("");
    setAmendmentText("");
  };

  const submitQuestion = async (event: React.FormEvent) => {
    event.preventDefault();
    await onAction({
      action: "question",
      committeeId: committee.id,
      question,
      targetOffice,
    });
    setQuestion("");
  };

  return (
    <section
      id={`committee-${committee.id}`}
      className="lr-card lr-card-pad scroll-mt-24 space-y-5"
      aria-labelledby={`committee-${committee.id}-title`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={`committee-${committee.id}-title`} className="lr-section-title">
            {committee.name}
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-[var(--lr-ink-soft)]">
            {committee.description}
          </p>
        </div>
        <div className="text-left text-sm">
          {committee.chair ? (
            <div className="flex items-center gap-3">
              <Avatar
                url={committee.chair.avatarUrl}
                alt={`Portrait of ${committee.chair.name}`}
                name={committee.chair.name}
                size="h-10 w-10"
              />
              <div>
                <span className="lr-status">Chair</span>
                <p className="mt-1 font-medium">{memberLabel(committee.chair)}</p>
                <p className="lr-meta">{committee.chair.partyName}</p>
              </div>
            </div>
          ) : election?.status === "open" ? (
            <span className="lr-status">Chair election open</span>
          ) : (
            <span className="lr-status">Chair vacant</span>
          )}
        </div>
      </div>

      {election ? (
        <div className="rounded border border-[var(--lr-card-border)] bg-[var(--lr-surface-subtle)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--lr-ink-soft)]">
              {election.status === "open" ? "Chair election" : "Last chair election"}
            </h3>
            <span className="lr-meta">
              {election.status === "open"
                ? `Voting closes on turn ${election.closesTurn}`
                : `${election.ballotsCast} ballots counted`}
            </span>
          </div>
          {election.status === "open" ? (
            <p className="lr-meta mt-1">
              Seated committee members may stand or vote. A tie breaks by party seats in the
              Assembly.
            </p>
          ) : null}
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {election.candidates.map((candidate) => {
              const selected = election.viewerBallotCandidateId === candidate.memberId;
              return (
                <li
                  key={candidate.memberId}
                  className="flex items-center justify-between gap-2 rounded border border-[var(--lr-card-border)] bg-[var(--lr-card-bg)] px-3 py-2 text-sm"
                >
                  <span>
                    <span className="block font-medium">{candidate.name}</span>
                    <span className="lr-meta">
                      {candidate.partyName}
                      {candidate.nominatedBy === "party" ? " · party nominee" : " · member"}
                    </span>
                  </span>
                  {election.status === "open" ? (
                    <button
                      type="button"
                      className={`lr-btn lr-btn-sm ${selected ? "" : "lr-btn-primary"}`}
                      disabled={busy || !isMember}
                      onClick={() =>
                        onAction({
                          action: "vote_chair",
                          committeeId: committee.id,
                          candidateId: candidate.memberId,
                        })
                      }
                    >
                      {selected ? "Your vote" : "Vote"}
                    </button>
                  ) : election.winnerMemberId === candidate.memberId ? (
                    <span className="lr-status">Elected</span>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {election.status === "open" && isMember ? (
            <button
              type="button"
              className="lr-btn lr-btn-sm mt-3"
              disabled={
                busy || election.candidates.some((row) => row.memberId === model.viewer.memberId)
              }
              onClick={() => onAction({ action: "nominate", committeeId: committee.id })}
            >
              Stand for chair
            </button>
          ) : null}
        </div>
      ) : null}

      <div>
        <h3 className="text-sm font-semibold text-[var(--lr-ink-soft)]">
          Members ({committee.members.length})
        </h3>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {committee.partyGroups.map((group) => (
            <div
              key={group.party}
              className="rounded border border-[var(--lr-card-border)] p-3"
              style={{ borderLeftColor: group.partyColor, borderLeftWidth: 3 }}
            >
              <p className="text-sm font-medium">
                {group.partyName} <span className="lr-meta">({group.seats})</span>
              </p>
              <ul className="mt-1 space-y-0.5 text-sm">
                {group.members.map((member) => (
                  <li key={member.memberId} className="flex items-center justify-between gap-2">
                    <span>{memberLabel(member)}</span>
                    {member.constituencyId ? (
                      <span className="lr-meta">
                        {resolveTerenaConstituencyName(member.constituencyId)}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded border border-[var(--lr-card-border)] bg-[var(--lr-surface-subtle)] p-3">
        <h3 className="text-sm font-semibold text-[var(--lr-ink-soft)]">Committee assignments</h3>
        <p className="lr-meta mt-1">
          {committee.assignmentWindow
            ? committee.assignmentWindow.closed
              ? "The six-turn assignment window for this term has closed. Unfilled seats are assigned automatically in proportion to Assembly seats. Floor Leaders may still replace their party's members."
              : `Floor Leader assignment window: closes on turn ${committee.assignmentWindow.closesTurn}. Floor Leaders have six turns from the start of a term to fill their party's allocated seats; unfilled seats then go to automatic proportional assignment.`
            : "Floor Leaders fill their party's allocated seats. Unfilled seats go to automatic proportional assignment after the six-turn window."}
        </p>
        {pendingLeaderRequests.length > 0 ? (
          <ul className="mt-2 space-y-1 text-sm">
            {pendingLeaderRequests.map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--lr-card-border)] bg-[var(--lr-card-bg)] px-2 py-1.5"
              >
                <span>
                  {request.name} <span className="lr-meta">({request.partyName})</span>
                </span>
                <span className="flex gap-1">
                  <button
                    type="button"
                    className="lr-btn lr-btn-sm lr-btn-primary"
                    disabled={busy}
                    onClick={() =>
                      onAction({
                        action: "appoint_member",
                        committeeId: committee.id,
                        memberId: request.memberId,
                      })
                    }
                  >
                    Appoint
                  </button>
                  <button
                    type="button"
                    className="lr-btn lr-btn-sm"
                    disabled={busy}
                    onClick={() =>
                      onAction({
                        action: "decline_request",
                        committeeId: committee.id,
                        requestId: request.id,
                      })
                    }
                  >
                    Decline
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {isFloorLeaderHere ? (
          <div className="mt-2 space-y-2 text-sm">
            {ownPartyMembers.length > 0 ? (
              <ul className="space-y-1">
                {ownPartyMembers.map((member) => (
                  <li key={member.memberId} className="flex items-center justify-between gap-2">
                    <span>
                      {member.name} <span className="lr-meta">({member.partyName})</span>
                    </span>
                    <button
                      type="button"
                      className="lr-btn lr-btn-sm"
                      disabled={busy}
                      onClick={() =>
                        onAction({
                          action: "remove_member",
                          committeeId: committee.id,
                          memberId: member.memberId,
                        })
                      }
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-[12rem] flex-1">
                <span className="lr-meta block">Appoint a member of your party</span>
                <select
                  className="mt-1 w-full rounded border border-[var(--lr-card-border)] bg-[var(--lr-card-bg)] px-2 py-1 text-sm"
                  value={appointId}
                  onChange={(event) => setAppointId(event.target.value)}
                >
                  <option value="">Select a seated member</option>
                  {appointable.map((member) => (
                    <option key={member.memberId} value={member.memberId}>
                      {member.name} ({member.partyName})
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="lr-btn lr-btn-sm lr-btn-primary"
                disabled={busy || !appointId}
                onClick={() =>
                  void onAction({
                    action: "appoint_member",
                    committeeId: committee.id,
                    memberId: appointId,
                  }).then(() => setAppointId(""))
                }
              >
                Appoint
              </button>
            </div>
          </div>
        ) : null}
        {canRequest ? (
          <button
            type="button"
            className="lr-btn lr-btn-sm mt-2"
            disabled={busy}
            onClick={() => onAction({ action: "request_assignment", committeeId: committee.id })}
          >
            Request assignment to this committee
          </button>
        ) : null}
        {committee.assignmentRequests.some((request) => request.status === "pending") &&
        !isFloorLeaderHere ? (
          <p className="lr-meta mt-2">
            Pending requests:{" "}
            {committee.assignmentRequests
              .filter((request) => request.status === "pending")
              .map((request) => request.name)
              .join(", ")}
          </p>
        ) : null}
      </div>

      <div>
        <h3 className="text-sm font-semibold text-[var(--lr-ink-soft)]">Bill reviews</h3>
        {committee.reviews.length === 0 ? (
          <p className="lr-meta mt-1">No committee reviews have been recorded yet.</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {committee.reviews.slice(0, 8).map((group) => (
              <li
                key={group.billId}
                className="rounded border border-[var(--lr-card-border)] p-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/congress/bills/${group.billId}`} className="lr-link font-medium">
                    {group.billTitle}
                  </Link>
                  <span className="lr-status">
                    {group.report.status === "reported"
                      ? group.report.recommendationLabel
                      : `Review open (${group.report.recorded}/${group.report.quorum})`}
                  </span>
                </div>
                <ul className="mt-2 space-y-1">
                  {group.reviews.slice(-4).map((review) => (
                    <li key={review.memberId} className="text-[var(--lr-ink-soft)]">
                      <span className="font-medium text-[var(--lr-ink)]">{review.memberName}</span>{" "}
                      <span className="lr-meta">({review.partyName})</span>:{" "}
                      {review.recommendationLabel}
                      {review.note ? ` · ${review.note}` : ""}
                      {review.amendment ? (
                        <span className="mt-1 block rounded bg-[var(--lr-surface-subtle)] p-2 text-xs">
                          Amendment: {review.amendment.title}. {review.amendment.text}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="text-sm font-semibold text-[var(--lr-ink-soft)]">Ministerial oversight</h3>
        {committee.oversight.length === 0 ? (
          <p className="lr-meta mt-1">No oversight questions are on record.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {committee.oversight.slice(0, 6).map((row) => (
              <li
                key={row.id}
                className="rounded border border-[var(--lr-card-border)] p-3 text-sm"
              >
                <p>
                  <span className="font-medium">{row.question}</span>
                </p>
                <p className="lr-meta mt-1">
                  Asked by {row.askedByName} (party {row.askedByParty}) on turn {row.askedAtTurn} ·
                  to {row.targetOffice}
                </p>
                {row.status === "answered" ? (
                  <p className="mt-2 rounded bg-[var(--lr-surface-subtle)] p-2">
                    <span className="font-medium">{row.answeredByName ?? "Executive"}:</span>{" "}
                    {row.answer}
                  </p>
                ) : model.viewer.canAnswerOversight ? (
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <label className="min-w-[220px] flex-1 text-xs">
                      <span className="lr-meta">Answer as the executive</span>
                      <textarea
                        className="mt-1 w-full rounded border border-[var(--lr-card-border)] bg-[var(--lr-card-bg)] px-2 py-1 text-sm"
                        rows={2}
                        value={answers[row.id] ?? ""}
                        onChange={(event) =>
                          setAnswers((current) => ({ ...current, [row.id]: event.target.value }))
                        }
                        placeholder="Write the ministry answer"
                      />
                    </label>
                    <button
                      type="button"
                      className="lr-btn lr-btn-sm lr-btn-primary"
                      disabled={busy || !(answers[row.id] ?? "").trim()}
                      onClick={async () => {
                        await onAction({
                          action: "answer",
                          committeeId: committee.id,
                          questionId: row.id,
                          answer: answers[row.id] ?? "",
                        });
                        setAnswers((current) => ({ ...current, [row.id]: "" }));
                      }}
                    >
                      Send answer
                    </button>
                  </div>
                ) : (
                  <p className="lr-meta mt-2">Awaiting an executive answer.</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {isMember ? (
        <div className="grid gap-4 rounded border border-[var(--lr-card-border)] bg-[var(--lr-surface-subtle)] p-3 lg:grid-cols-2">
          <form className="space-y-2" onSubmit={submitReview}>
            <h3 className="text-sm font-semibold text-[var(--lr-ink-soft)]">Record a review</h3>
            {openBills.length === 0 ? (
              <p className="lr-meta">No open bills are currently before this committee.</p>
            ) : (
              <>
                <label className="block text-xs">
                  <span className="lr-meta">Bill</span>
                  <select
                    className="mt-1 w-full rounded border border-[var(--lr-card-border)] bg-[var(--lr-card-bg)] px-2 py-1 text-sm"
                    value={billId}
                    onChange={(event) => setBillId(event.target.value)}
                  >
                    {openBills.map((bill) => (
                      <option key={bill.id} value={bill.id}>
                        {displayDomesticCurrencyText(bill.title, "TER")}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="lr-meta">Recommendation</span>
                  <select
                    className="mt-1 w-full rounded border border-[var(--lr-card-border)] bg-[var(--lr-card-bg)] px-2 py-1 text-sm"
                    value={recommendation}
                    onChange={(event) =>
                      setRecommendation(event.target.value as TerenaCommitteeRecommendation)
                    }
                  >
                    {(
                      Object.keys(
                        TERENA_COMMITTEE_RECOMMENDATION_LABEL
                      ) as TerenaCommitteeRecommendation[]
                    ).map((value) => (
                      <option key={value} value={value}>
                        {TERENA_COMMITTEE_RECOMMENDATION_LABEL[value]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="lr-meta">Review note (optional)</span>
                  <textarea
                    className="mt-1 w-full rounded border border-[var(--lr-card-border)] bg-[var(--lr-card-bg)] px-2 py-1 text-sm"
                    rows={2}
                    maxLength={600}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Explain your recommendation"
                  />
                </label>
                {recommendation === "recommend_amend" ? (
                  <>
                    <label className="block text-xs">
                      <span className="lr-meta">Amendment title</span>
                      <input
                        className="mt-1 w-full rounded border border-[var(--lr-card-border)] bg-[var(--lr-card-bg)] px-2 py-1 text-sm"
                        value={amendmentTitle}
                        onChange={(event) => setAmendmentTitle(event.target.value)}
                        maxLength={120}
                      />
                    </label>
                    <label className="block text-xs">
                      <span className="lr-meta">Amendment text</span>
                      <textarea
                        className="mt-1 w-full rounded border border-[var(--lr-card-border)] bg-[var(--lr-card-bg)] px-2 py-1 text-sm"
                        rows={4}
                        value={amendmentText}
                        onChange={(event) => setAmendmentText(event.target.value)}
                        maxLength={4000}
                      />
                    </label>
                  </>
                ) : null}
                <button
                  type="submit"
                  className="lr-btn lr-btn-sm lr-btn-primary"
                  disabled={busy || !billId}
                >
                  Record review
                </button>
              </>
            )}
          </form>
          <form className="space-y-2" onSubmit={submitQuestion}>
            <h3 className="text-sm font-semibold text-[var(--lr-ink-soft)]">Question a minister</h3>
            <label className="block text-xs">
              <span className="lr-meta">Office</span>
              <input
                className="mt-1 w-full rounded border border-[var(--lr-card-border)] bg-[var(--lr-card-bg)] px-2 py-1 text-sm"
                value={targetOffice}
                onChange={(event) => setTargetOffice(event.target.value)}
                maxLength={80}
              />
            </label>
            <label className="block text-xs">
              <span className="lr-meta">Question</span>
              <textarea
                className="mt-1 w-full rounded border border-[var(--lr-card-border)] bg-[var(--lr-card-bg)] px-2 py-1 text-sm"
                rows={4}
                maxLength={500}
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="What does the committee want the minister to explain?"
              />
            </label>
            <button
              type="submit"
              className="lr-btn lr-btn-sm lr-btn-primary"
              disabled={busy || question.trim().length < 10}
            >
              Submit question
            </button>
          </form>
        </div>
      ) : (
        <p className="lr-meta">
          Only seated members of this committee may vote for its chair, record reviews or question
          ministers. The records above are public.
        </p>
      )}
    </section>
  );
}

export function CommitteesClient({ initial }: { initial: TerenaCommitteesReadModel | null }) {
  const [model, setModel] = useState<TerenaCommitteesReadModel | null>(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/country/ter/assembly/committees", { cache: "no-store" });
    if (!response.ok) return;
    setModel((await response.json()) as TerenaCommitteesReadModel);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/country/ter/assembly/committees", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: TerenaCommitteesReadModel | null) => {
        if (!cancelled && data) setModel(data);
      })
      .catch(() => {
        if (!cancelled) setError("The committee directory could not be refreshed.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onAction = useCallback(
    async (body: Record<string, unknown>) => {
      setBusy(true);
      setMessage(null);
      setError(null);
      try {
        const response = await fetch("/api/country/ter/assembly/committees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const payload = (await response.json().catch(() => ({}))) as {
          message?: string;
          error?: string;
        };
        if (!response.ok) {
          setError(payload.error ?? "The action could not be completed.");
        } else {
          setMessage(payload.message ?? "Saved.");
          await refresh();
        }
      } catch {
        setError("The action could not be completed. Try again.");
      } finally {
        setBusy(false);
      }
    },
    [refresh]
  );

  if (!model) {
    return (
      <section className="lr-card lr-card-pad">
        <h2 className="lr-section-title">Committee records are unavailable</h2>
        <p className="lr-meta mt-2">
          The Assembly committee directory could not be loaded. Refresh the page to try again.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      <div aria-live="polite" className="min-h-5 text-sm">
        {message ? <p className="text-[var(--lr-ink-soft)]">{message}</p> : null}
        {error ? (
          <div role="alert" className="lr-alert lr-alert-error">
            {error}
          </div>
        ) : null}
      </div>
      {model.viewer.canActAsMember ? (
        <p className="lr-meta">
          You are a member of {model.viewer.committees.length} committee
          {model.viewer.committees.length === 1 ? "" : "s"}. Your action forms appear in those
          sections.
        </p>
      ) : (
        <p className="lr-meta">
          Public records are shown below. Seated committee members and executive officeholders can
          act when signed in.
        </p>
      )}
      <section className="lr-card overflow-hidden" aria-label="Committee directory">
        <div className="border-b border-[var(--lr-divider)] p-4">
          <div className="lr-row-wrap !items-end !justify-between">
            <div>
              <h2 className="lr-section-title">Committee directory</h2>
              <p className="lr-meta mt-1">
                Select a committee to open its members, bill reviews and oversight record.
              </p>
            </div>
            <div className="text-right">
              <p className="lr-meta">
                {model.committees.filter((committee) => committee.chair).length} of{" "}
                {model.committees.length} chairs seated
              </p>
              <PortraitNoticeLink className="mt-1" />
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[var(--lr-surface-muted)] text-xs uppercase tracking-wide text-[var(--lr-muted)]">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Committee
                </th>
                <th scope="col" className="px-3 py-2">
                  Chair
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Members
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Reviews
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Oversight
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Open bills
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--lr-divider)]">
              {model.committees.map((committee) => {
                const openBills = model.openBills.filter(
                  (bill) => bill.committeeId === committee.id || bill.committeeId === null
                ).length;
                return (
                  <tr key={committee.id} className="hover:bg-[var(--lr-surface-subtle)]">
                    <th scope="row" className="px-3 py-2 font-medium">
                      <Link href={`#committee-${committee.id}`} className="lr-link">
                        {committee.name}
                      </Link>
                      <span className="mt-0.5 block text-xs font-normal text-[var(--lr-muted)]">
                        {committee.shortName}
                      </span>
                    </th>
                    <td className="px-3 py-2">
                      {committee.chair ? (
                        <span className="flex items-center gap-2">
                          {committee.chair.avatarUrl ? (
                            <Avatar
                              url={committee.chair.avatarUrl}
                              alt={`Portrait of ${committee.chair.name}`}
                              name={committee.chair.name}
                              size="h-7 w-7"
                            />
                          ) : null}
                          <span>
                            <span className="block">{committee.chair.name}</span>
                            <span className="lr-meta block">{committee.chair.partyName}</span>
                          </span>
                        </span>
                      ) : (
                        <span className="lr-meta">
                          {committee.chairElection?.status === "open" ? "Election open" : "Vacant"}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {committee.members.length}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {committee.reviews.length}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {committee.oversight.length}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {openBills > 0 ? (
                        <Link href="/assembly/legislation" className="lr-link">
                          {openBills}
                        </Link>
                      ) : (
                        0
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {model.committees.map((committee) => (
        <CommitteeCard
          key={committee.id}
          committee={committee}
          model={model}
          busy={busy}
          onAction={onAction}
        />
      ))}
    </div>
  );
}
