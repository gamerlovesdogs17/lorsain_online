"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  formatLorsain,
  formatLorsainCompact,
  formatLorsainNumber,
} from "@/lib/currency/lorsainCurrency";

interface ProfileResponse {
  currentTurn: number;
  currentYear: number;
  regions: Array<{ id: string; name: string }>;
  organization: {
    id: string;
    slug: string;
    canonicalId: string;
    name: string;
    shortName: string;
    category: string;
    categoryLabel: string;
    description: string;
    constituencyLabel: string;
    regions: string[];
    issueIds: string[];
    issues: string[];
    priorities: Array<{ issueId: string; name: string; salience: number; direction: number }>;
    status: string;
    leadership: { kind: string; name: string; title: string; sinceTurn: number | null };
    treasury: number;
    capacity: number;
    baseConstituents: number;
    explicitMemberCount: number;
    linkedSectorTypes: string[];
    alignment: number;
    restriction: {
      reason: string;
      imposedTurn: number;
      caseFiled: boolean;
      reviewNote: string;
    } | null;
  };
  viewer: {
    characterId: string;
    name: string;
    actions: number;
    membership: {
      role: string;
      joinedTurn: number;
      duesPaidTotal: number;
      contributionTotal: number;
      participationScore: number;
    } | null;
    isLeader: boolean;
    canAssumeLeadership: boolean;
    assumptions: string[];
  } | null;
  membershipOptions: {
    joinable: boolean;
    joinBlockedReason: string | null;
    dues: number;
    treasury: number;
  };
  members: Array<{
    memberKind: string;
    memberName: string;
    role: string;
    joinedTurn: number;
    duesPaidTotal: number;
    contributionTotal: number;
    participationScore: number;
  }>;
  advocacy: Array<{
    id: string;
    kind: string;
    targetKind?: string;
    targetName?: string;
    stance?: string;
    issueName: string;
    turn: number;
    note: string;
    amount?: number;
    conditions?: string[];
    active: boolean;
    actorName: string;
    createdAt: string;
  }>;
  events: Array<{
    id: string;
    orgSlug: string | null;
    kind: string;
    title: string;
    description: string;
    regionNames: string[];
    status: string;
    startTurn: number;
    durationTurns: number;
    endTurn: number;
    plannedParticipants: number;
    actualParticipants: number;
    capacityCost: number;
    moneyCost: number;
    permitStatus: string;
    permitNote?: string;
    outcomeSummary?: string;
    createdByName: string;
    createdTurn: number;
  }>;
  mediaPosts: Array<{
    id: string;
    title: string;
    content: string;
    newsKind: "report" | "editorial";
    authorName: string;
    regions: string[];
    turn: number | null;
    createdAt: string;
  }>;
  outletState: {
    ownership: string;
    editorialStance: number;
    audienceSize: number;
    credibility: number;
    licenseStatus: string;
    reportsPerTurn: number;
    editorialsPerTurn: number;
    editorialCapacity: number;
    editorialPostsThisTurn: number;
    allowedEditorialsThisTurn: number;
    canPublishEditorial: boolean;
    blockedReason: string | null;
    reach: string[];
  } | null;
  billOptions: Array<{
    id: string;
    title: string;
    summary: string;
    status: string;
    sponsorName: string;
    issues: string[];
    stance: "support" | "oppose" | "neutral";
    score: number;
    relevant: boolean;
  }>;
  officialOptions: Array<{
    targetKind: "character" | "npp";
    targetId: string;
    name: string;
    party: string;
    role: string;
    relationshipScore: number;
  }>;
  candidateOptions: Array<{
    targetKind: "character" | "npp";
    targetId: string;
    name: string;
    basis: string;
  }>;
  myCorporations: Array<{ id: string; name: string; type: string; liquidCapital: number }>;
  nativeUnions: Array<{
    id: string;
    name: string;
    sectorType: string;
    approval: number;
    treasury: number;
    duesPerWorkerAnnual: number;
    suspended: boolean;
    hasPlayerLeader: boolean;
    activeServices: string[];
  }>;
  labourRelations: {
    campaigns: Array<{
      id: string;
      unionId: string;
      unionName: string;
      sectorType: string;
      status: string;
      currentOfferWage: number | null;
      escalationLevel: string;
      startedAtTurn: number | null;
    }>;
    agreements: Array<{
      id: string;
      unionId: string;
      unionName: string;
      sectorType: string;
      wageLevel: number;
      status: string;
      expiresAtTurn: number;
      sectorCount: number;
    }>;
  };
  constitution: {
    civilLiberties: string;
    pressFreedom: string;
    civilSocietyNote: string;
    pressNote: string;
    permitRequiredForProtest: boolean;
    permitRequiredForCampaign: boolean;
    registrationRequired: boolean;
    suspensionAuthority: string;
    restrictionReviewable: boolean;
  };
  activeEventCount: number;
}

const ADVOCACY_LABELS: Record<string, string> = {
  bill_stance: "Bill position",
  candidate_endorsement: "Candidate endorsement",
  legislative_recommendation: "Legislative recommendation",
  meeting: "Meeting with official",
  policy_commitment: "Policy commitment",
  public_statement: "Public statement",
  contribution: "Contribution",
  media_contribution: "Editorial published",
};

const EVENT_KINDS: Array<[string, string]> = [
  ["petition", "Petition"],
  ["campaign", "Public campaign"],
  ["protest", "Protest"],
  ["demonstration", "Demonstration"],
  ["meeting", "Public meeting"],
];

const EVENT_STATUS_LABELS: Record<string, string> = {
  planned: "Planned",
  active: "Active now",
  completed: "Completed",
  cancelled: "Cancelled",
  blocked: "Blocked",
};

const PERMIT_LABELS: Record<string, string> = {
  not_required: "Permit not required",
  pending: "Permit pending",
  granted: "Permit granted",
  denied: "Permit denied",
};

function modeLabel(value: string): string {
  return value.replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());
}

function stanceLabel(value: string): string {
  if (value === "support") return "Supports";
  if (value === "oppose") return "Opposes";
  if (value === "conditional") return "Conditional";
  return "Neutral";
}

function alignmentLabel(value: number): string {
  if (value >= 0.35) return "Close to the governing order";
  if (value >= 0.1) return "Leaning toward the governing order";
  if (value <= -0.35) return "Opposed to the governing order";
  if (value <= -0.1) return "Leaning against the governing order";
  return "Mixed relationship";
}

export function OrganizationProfileClient({ slug }: { slug: string }) {
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/civil-society/${slug}`, { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error ?? "Organization not found.");
      setData(body as ProfileResponse);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Organization not found.");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const postAction = useCallback(
    async (payload: Record<string, unknown>, successMessage: string) => {
      setBusy(true);
      setNotice(null);
      try {
        const res = await fetch(`/api/civil-society/${slug}/actions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body?.error ?? "The action could not be completed.");
        setNotice({ kind: "ok", text: successMessage });
        await load();
        return true;
      } catch (error) {
        setNotice({
          kind: "error",
          text: error instanceof Error ? error.message : "The action could not be completed.",
        });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [slug, load]
  );

  if (loading && !data) {
    return (
      <div className="lr-page">
        <div className="lr-container pb-10 pt-6 md:pt-8 space-y-3" aria-busy="true">
          <div className="lr-skeleton h-5 w-40" />
          <div className="lr-skeleton h-9 w-2/3" />
          <div className="lr-skeleton h-4 w-full" />
        </div>
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="lr-page">
        <div className="lr-container pb-10 pt-6 md:pt-8">
          <div className="lr-alert lr-alert-error">
            {loadError ?? "Organization not found."}{" "}
            <Link href="/civil-society" className="lr-link font-semibold">
              Back to the directory
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const org = data.organization;
  const viewer = data.viewer;
  const membership = viewer?.membership ?? null;
  const isLeader = viewer?.isLeader ?? false;
  const unionOrg = org.category === "union";
  const mediaOrg = org.category === "media";

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <Link href="/civil-society" className="lr-link font-semibold">
            Civil society directory
          </Link>
          <span aria-hidden="true" className="text-[var(--lr-muted)]">
            /
          </span>
          <span className="text-[var(--lr-muted)]">{org.categoryLabel}</span>
        </div>

        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">{org.categoryLabel}</p>
              <h1 className="lr-title mt-1">{org.name}</h1>
              <p className="lr-lede mt-2">{org.description}</p>
              <p className="lr-meta mt-2">
                {org.constituencyLabel} · {org.regions.slice(0, 5).join(", ")}
                {org.regions.length > 5 ? " and more" : ""}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {org.status === "suspended" ? (
                <span className="lr-status lr-status-warning">Restricted</span>
              ) : (
                <span className="lr-status lr-status-accent">Active</span>
              )}
              {viewer?.isLeader ? <span className="lr-status">Leader</span> : null}
              {membership && !viewer?.isLeader ? <span className="lr-status">Member</span> : null}
              {unionOrg ? (
                <Link href="/unions" className="lr-btn lr-btn-sm">
                  Native union directory
                </Link>
              ) : null}
            </div>
          </div>
        </header>

        {org.restriction ? (
          <div className="lr-alert lr-alert-error mt-5">
            <strong>Restriction in force:</strong> {org.restriction.reason} (imposed turn{" "}
            {org.restriction.imposedTurn}).{" "}
            {org.restriction.caseFiled
              ? "A constitutional review case has been filed."
              : "No review case is linked."}{" "}
            {org.restriction.reviewNote}
          </div>
        ) : null}

        {notice ? (
          <div className={`lr-alert ${notice.kind === "ok" ? "" : "lr-alert-error"} mt-4`}>
            {notice.text}
          </div>
        ) : null}

        <div className="lr-card lr-card-pad mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <StatCell label="Treasury" value={formatLorsainCompact(org.treasury)} />
          <StatCell
            label="Organizing capacity"
            value={`${formatLorsainNumber(org.capacity)} / 100`}
          />
          <StatCell
            label="Constituency"
            value={formatLorsainNumber(org.baseConstituents + org.explicitMemberCount)}
            hint="Derived constituents and explicit members are kept separate and never added twice in the same count."
          />
          <StatCell label="Explicit members" value={formatLorsainNumber(org.explicitMemberCount)} />
          <StatCell
            label="Government alignment"
            value={`${org.alignment >= 0 ? "+" : ""}${formatLorsainNumber(org.alignment, 1)}`}
            hint={alignmentLabel(org.alignment)}
          />
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
          <div className="space-y-5">
            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Priorities and policy positions</h2>
              <div className="lr-table-wrap mt-3">
                <table className="lr-table">
                  <thead>
                    <tr>
                      <th>Issue</th>
                      <th>Priority weight</th>
                      <th>Direction</th>
                    </tr>
                  </thead>
                  <tbody>
                    {org.priorities.map((priority) => (
                      <tr key={priority.issueId}>
                        <td className="font-medium">{priority.name}</td>
                        <td className="tabular-nums">{formatLorsainNumber(priority.salience)}</td>
                        <td className="tabular-nums">
                          {priority.direction >= 0 ? "+" : ""}
                          {formatLorsainNumber(priority.direction, 2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[var(--lr-muted)]">
                Positions are evaluated against the organization&apos;s priorities, membership
                interests, leadership and working relationships. Support is conditional and can
                change as bills, officials and conditions change.
              </p>
            </section>

            <section className="lr-card lr-card-pad">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="lr-section-title">Membership and participation</h2>
                  <p className="lr-meta mt-1">
                    Dues and contributions are real transfers. Organizing capacity is spent on
                    actions and regenerates each turn.
                  </p>
                </div>
                {viewer ? (
                  <span className="lr-status">{formatLorsainNumber(viewer.actions)} actions</span>
                ) : null}
              </div>

              {!viewer ? (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <p className="text-sm text-[var(--lr-muted)]">
                    Sign in with a Terena character to join, contribute or take part.
                  </p>
                  <Link href="/login" className="lr-btn lr-btn-primary lr-btn-sm">
                    Sign in
                  </Link>
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  {membership ? (
                    <div className="rounded border border-[var(--lr-divider)] p-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold">
                            {isLeader ? "Organization leader" : modeLabel(membership.role)}
                          </p>
                          <p className="mt-1 text-xs text-[var(--lr-muted)]">
                            Joined turn {membership.joinedTurn} · Participation{" "}
                            {formatLorsainNumber(membership.participationScore)} · Dues paid{" "}
                            {formatLorsain(membership.duesPaidTotal)} · Contributions{" "}
                            {formatLorsain(membership.contributionTotal)}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="lr-btn lr-btn-sm"
                          disabled={busy}
                          onClick={() =>
                            void postAction({ action: "leave" }, "You have left the organization.")
                          }
                        >
                          Leave
                        </button>
                      </div>
                    </div>
                  ) : data.membershipOptions.joinable ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        className="lr-btn lr-btn-primary lr-btn-sm"
                        disabled={busy}
                        onClick={() =>
                          void postAction({ action: "join" }, `You joined ${org.name}.`)
                        }
                      >
                        Join organization ({formatLorsain(data.membershipOptions.dues)} dues)
                      </button>
                      <span className="text-xs text-[var(--lr-muted)]">
                        Dues are paid from your personal cash into the organization treasury.
                      </span>
                    </div>
                  ) : (
                    <p className="text-sm text-[var(--lr-muted)]">
                      {data.membershipOptions.joinBlockedReason ??
                        "This organization is not accepting ordinary memberships."}
                    </p>
                  )}

                  {!unionOrg ? (
                    <ContributionBox
                      busy={busy}
                      onContribute={(amount) =>
                        postAction(
                          { action: "contribute", amount },
                          `Contributed ${formatLorsain(amount)} to ${org.name}.`
                        )
                      }
                    />
                  ) : null}

                  {data.myCorporations.length > 0 && !unionOrg ? (
                    <CorporateContributionBox
                      corporations={data.myCorporations}
                      busy={busy}
                      onSubmit={(corporationId, amount) =>
                        postAction(
                          {
                            action: "corporate_contribute",
                            corporationId,
                            amount,
                          },
                          `Corporate contribution of ${formatLorsain(amount)} recorded.`
                        )
                      }
                    />
                  ) : null}

                  {viewer.canAssumeLeadership ? (
                    <div className="rounded border border-[var(--lr-divider)] p-3">
                      <p className="text-sm font-semibold">Leadership seat is open</p>
                      <p className="mt-1 text-xs text-[var(--lr-muted)]">
                        Active members with at least 4 participation points can assume the open
                        leadership seat.
                      </p>
                      <button
                        type="button"
                        className="lr-btn lr-btn-primary lr-btn-sm mt-2"
                        disabled={busy}
                        onClick={() =>
                          void postAction(
                            { action: "assume_leadership" },
                            "You are now the organization's leader."
                          )
                        }
                      >
                        Assume leadership
                      </button>
                    </div>
                  ) : null}
                  {!isLeader && viewer.assumptions.length > 0 && !membership ? (
                    <p className="text-xs text-[var(--lr-muted)]">{viewer.assumptions[0]}</p>
                  ) : null}
                </div>
              )}
            </section>

            {isLeader ? <LeaderActions data={data} busy={busy} postAction={postAction} /> : null}

            <section className="lr-card lr-card-pad">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="lr-section-title">Civic events</h2>
                  <p className="lr-meta mt-1">
                    Public events are recorded before they happen and conclude with a persisted
                    outcome.
                  </p>
                </div>
                <span className="lr-status">{data.activeEventCount} open</span>
              </div>
              {data.events.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--lr-muted)]">
                  This organization has not organized any civic events yet.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {data.events.map((event) => (
                    <article
                      key={event.id}
                      className="rounded border border-[var(--lr-divider)] p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="lr-label">
                            {EVENT_KINDS.find(([kind]) => kind === event.kind)?.[1] ?? event.kind} ·{" "}
                            {event.createdByName}
                          </p>
                          <h3 className="mt-1 text-base font-semibold">{event.title}</h3>
                        </div>
                        <span className="lr-status">
                          {EVENT_STATUS_LABELS[event.status] ?? event.status}
                        </span>
                      </div>
                      {event.description ? (
                        <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                          {event.description}
                        </p>
                      ) : null}
                      <p className="mt-2 text-xs text-[var(--lr-muted)]">
                        {event.regionNames.join(", ") || "Nationwide"} · Planned start turn{" "}
                        {event.startTurn} · {event.durationTurns} turn
                        {event.durationTurns === 1 ? "" : "s"} ·{" "}
                        {PERMIT_LABELS[event.permitStatus] ?? event.permitStatus} ·{" "}
                        {formatLorsainNumber(event.actualParticipants)} of{" "}
                        {formatLorsainNumber(event.plannedParticipants)} participants
                      </p>
                      {event.permitNote ? (
                        <p className="mt-1 text-xs text-[var(--lr-muted)]">{event.permitNote}</p>
                      ) : null}
                      {event.outcomeSummary ? (
                        <p className="mt-2 text-sm leading-relaxed">{event.outcomeSummary}</p>
                      ) : null}
                      {viewer && (event.status === "active" || event.status === "planned") ? (
                        <button
                          type="button"
                          className="lr-btn lr-btn-primary lr-btn-sm mt-2"
                          disabled={busy}
                          onClick={() =>
                            void postAction(
                              { action: "rsvp_event", eventId: event.id },
                              `Participation recorded for "${event.title}".`
                            )
                          }
                        >
                          Participate (1 action)
                        </button>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </section>

            {mediaOrg && data.outletState ? (
              <MediaDeskPanel data={data} busy={busy} postAction={postAction} />
            ) : null}

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Advocacy and political record</h2>
              {data.advocacy.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--lr-muted)]">
                  No advocacy actions, meetings, endorsements or contributions have been recorded
                  yet.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[var(--lr-divider)]">
                  {data.advocacy.map((row) => (
                    <article key={row.id} className="py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="lr-status">
                            {ADVOCACY_LABELS[row.kind] ?? modeLabel(row.kind)}
                          </span>
                          {row.stance ? (
                            <span className="lr-status">{stanceLabel(row.stance)}</span>
                          ) : null}
                          {row.targetName ? (
                            <span className="text-sm font-semibold">{row.targetName}</span>
                          ) : null}
                          <span className="text-xs text-[var(--lr-muted)]">Turn {row.turn}</span>
                        </div>
                        <span className="text-xs text-[var(--lr-muted)]">
                          {row.active ? "Active" : "Expired"} · {row.actorName}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed">{row.note}</p>
                      {row.conditions && row.conditions.length > 0 ? (
                        <p className="mt-1 text-xs text-[var(--lr-muted)]">
                          Conditions: {row.conditions.join("; ")}
                        </p>
                      ) : null}
                      {typeof row.amount === "number" && row.amount > 0 ? (
                        <p className="mt-1 text-xs text-[var(--lr-muted)]">
                          Recorded amount: {formatLorsain(row.amount)}
                        </p>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-5">
            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Leadership</h2>
              <p className="mt-2 text-sm font-semibold">{org.leadership.name}</p>
              <p className="text-xs text-[var(--lr-muted)]">
                {org.leadership.title}
                {org.leadership.sinceTurn ? ` since turn ${org.leadership.sinceTurn}` : ""}
              </p>
              {isLeader ? <LeaderTitleForm busy={busy} postAction={postAction} /> : null}
              {data.officialOptions.length > 0 ? (
                <div className="mt-4 border-t border-[var(--lr-divider)] pt-3">
                  <p className="lr-label">Working relationships</p>
                  <ul className="mt-2 space-y-2">
                    {data.officialOptions.slice(0, 8).map((official) => (
                      <li key={`${official.targetKind}:${official.targetId}`} className="text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 truncate font-medium">{official.name}</span>
                          <span className="shrink-0 text-xs tabular-nums text-[var(--lr-muted)]">
                            {official.relationshipScore >= 0 ? "+" : ""}
                            {formatLorsainNumber(official.relationshipScore)}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--lr-muted)]">
                          {official.role} · {modeLabel(official.party)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>

            {data.nativeUnions.length > 0 ? (
              <section className="lr-card lr-card-pad">
                <h2 className="lr-section-title">Labour relations</h2>
                <p className="lr-meta mt-1">
                  Linked native unions keep their own membership, treasuries, bargaining campaigns
                  and agreements.
                </p>
                <div className="mt-3 space-y-3">
                  {data.nativeUnions.map((union) => (
                    <article key={union.id} className="border-t border-[var(--lr-divider)] pt-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold">
                            <Link href={`/unions/${union.id}`} className="lr-link">
                              {union.name}
                            </Link>
                          </h3>
                          <p className="text-xs text-[var(--lr-muted)]">
                            {modeLabel(union.sectorType)} · Approval{" "}
                            {formatLorsainNumber(union.approval)}
                          </p>
                        </div>
                        {union.suspended ? (
                          <span className="lr-status lr-status-warning">Suspended</span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs text-[var(--lr-muted)]">
                        Treasury {formatLorsainCompact(union.treasury)} · Dues{" "}
                        {formatLorsain(union.duesPerWorkerAnnual)} per worker per year
                      </p>
                    </article>
                  ))}
                </div>
                {data.labourRelations.campaigns.length > 0 ? (
                  <div className="mt-4 border-t border-[var(--lr-divider)] pt-3">
                    <p className="lr-label">Bargaining campaigns</p>
                    <ul className="mt-2 space-y-2 text-sm">
                      {data.labourRelations.campaigns.map((campaign) => (
                        <li key={campaign.id}>
                          <span className="font-medium">{modeLabel(campaign.status)}</span>:{" "}
                          {campaign.unionName} in {modeLabel(campaign.sectorType)}
                          {campaign.currentOfferWage != null
                            ? ` · offer wage index ${formatLorsainNumber(campaign.currentOfferWage, 2)}`
                            : ""}
                          {campaign.escalationLevel !== "none"
                            ? ` · industrial action: ${modeLabel(campaign.escalationLevel)}`
                            : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {data.labourRelations.agreements.length > 0 ? (
                  <div className="mt-4 border-t border-[var(--lr-divider)] pt-3">
                    <p className="lr-label">Active collective agreements</p>
                    <ul className="mt-2 space-y-2 text-sm">
                      {data.labourRelations.agreements.map((agreement) => (
                        <li key={agreement.id}>
                          {agreement.unionName} in {modeLabel(agreement.sectorType)} · wage level
                          index {formatLorsainNumber(agreement.wageLevel, 2)} · covers{" "}
                          {agreement.sectorCount} sector{agreement.sectorCount === 1 ? "" : "s"} ·
                          through turn {agreement.expiresAtTurn}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <Link href="/unions" className="lr-btn lr-btn-sm mt-3">
                  Open native unions
                </Link>
              </section>
            ) : null}

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Rights and supervision</h2>
              <dl className="mt-2 text-sm">
                <div className="lr-kv">
                  <dt>Civil liberties</dt>
                  <dd>{modeLabel(data.constitution.civilLiberties)}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Press freedom</dt>
                  <dd>{modeLabel(data.constitution.pressFreedom)}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Protest permit</dt>
                  <dd>
                    {data.constitution.permitRequiredForProtest ? "Required" : "Not required"}
                  </dd>
                </div>
                <div className="lr-kv">
                  <dt>Campaign permit</dt>
                  <dd>
                    {data.constitution.permitRequiredForCampaign ? "Required" : "Not required"}
                  </dd>
                </div>
                <div className="lr-kv">
                  <dt>Restriction review</dt>
                  <dd>
                    {data.constitution.restrictionReviewable ? "Judicial review" : "No review"}
                  </dd>
                </div>
              </dl>
              <p className="mt-2 text-xs leading-relaxed text-[var(--lr-muted)]">
                {data.constitution.civilSocietyNote}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--lr-muted)]">
                {data.constitution.pressNote}
              </p>
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Members</h2>
              {data.members.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--lr-muted)]">
                  No explicit members yet. The organization&apos;s constituency is still derived
                  from its native economic and regional base of{" "}
                  {formatLorsainNumber(org.baseConstituents)} people.
                </p>
              ) : (
                <div className="lr-table-wrap mt-3">
                  <table className="lr-table">
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th>Role</th>
                        <th>Participation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.members.slice(0, 20).map((member) => (
                        <tr key={`${member.memberKind}:${member.memberName}`}>
                          <td className="font-medium">{member.memberName}</td>
                          <td>{modeLabel(member.role)}</td>
                          <td className="tabular-nums">
                            {formatLorsainNumber(member.participationScore)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}

function StatCell({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div title={hint}>
      <p className="lr-label">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
      {hint ? (
        <p className="mt-0.5 text-[0.7rem] leading-snug text-[var(--lr-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

function ContributionBox({
  busy,
  onContribute,
}: {
  busy: boolean;
  onContribute: (amount: number) => Promise<boolean>;
}) {
  const [amount, setAmount] = useState("500");
  const parsed = Number(amount);
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded border border-[var(--lr-divider)] p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!Number.isFinite(parsed) || parsed < 100) return;
        await onContribute(Math.round(parsed));
      }}
    >
      <label className="text-xs text-[var(--lr-muted)]">
        Personal contribution
        <input
          className="lr-input mt-1 w-40"
          type="number"
          min={100}
          max={25_000_000}
          step={50}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>
      <button
        type="submit"
        className="lr-btn lr-btn-sm"
        disabled={busy || !Number.isFinite(parsed) || parsed < 100}
      >
        Contribute
      </button>
      <p className="w-full text-xs text-[var(--lr-muted)]">
        Transfers personal cash into the organization treasury. Contributions do not buy extra
        influence beyond the bounded organizing capacity rules.
      </p>
    </form>
  );
}

function CorporateContributionBox({
  corporations,
  busy,
  onSubmit,
}: {
  corporations: Array<{ id: string; name: string; liquidCapital: number }>;
  busy: boolean;
  onSubmit: (corporationId: string, amount: number) => Promise<boolean>;
}) {
  const [corporationId, setCorporationId] = useState(corporations[0]?.id ?? "");
  const [amount, setAmount] = useState("5000");
  const parsed = Number(amount);
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded border border-[var(--lr-divider)] p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!corporationId || !Number.isFinite(parsed) || parsed < 1_000) return;
        await onSubmit(corporationId, Math.round(parsed));
      }}
    >
      <label className="min-w-[190px] flex-1 text-xs text-[var(--lr-muted)]">
        Corporate contribution (chief executive only)
        <select
          className="lr-select mt-1 w-full"
          value={corporationId}
          onChange={(event) => setCorporationId(event.target.value)}
        >
          {corporations.map((corp) => (
            <option key={corp.id} value={corp.id}>
              {corp.name} ({formatLorsainCompact(corp.liquidCapital)} liquid capital)
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-[var(--lr-muted)]">
        Amount
        <input
          className="lr-input mt-1 w-36"
          type="number"
          min={1_000}
          max={10_000_000}
          step={500}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>
      <button type="submit" className="lr-btn lr-btn-sm" disabled={busy || !corporationId}>
        Authorize contribution
      </button>
      <p className="w-full text-xs text-[var(--lr-muted)]">
        One corporate contribution per corporation per organization each turn. The amount is debited
        from the corporation&apos;s liquid capital and recorded on the public advocacy record.
      </p>
    </form>
  );
}

function LeaderTitleForm({
  busy,
  postAction,
}: {
  busy: boolean;
  postAction: (payload: Record<string, unknown>, successMessage: string) => Promise<boolean>;
}) {
  const [title, setTitle] = useState("");
  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        if (title.trim().length < 3) return;
        const ok = await postAction(
          { action: "set_leader_title", title: title.trim() },
          "Leader title updated."
        );
        if (ok) setTitle("");
      }}
    >
      <label className="min-w-[160px] flex-1 text-xs text-[var(--lr-muted)]">
        Leader title
        <input
          className="lr-input mt-1 w-full"
          value={title}
          minLength={3}
          maxLength={60}
          placeholder="Example: Chair, President, General Secretary"
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <button type="submit" className="lr-btn lr-btn-sm" disabled={busy || title.trim().length < 3}>
        Update
      </button>
    </form>
  );
}

function LeaderActions({
  data,
  busy,
  postAction,
}: {
  data: ProfileResponse;
  busy: boolean;
  postAction: (payload: Record<string, unknown>, successMessage: string) => Promise<boolean>;
}) {
  const org = data.organization;
  const priorityIssues = org.priorities.map((row) => ({ id: row.issueId, label: row.name }));
  const [meetingTarget, setMeetingTarget] = useState("");
  const [meetingIssue, setMeetingIssue] = useState(priorityIssues[0]?.id ?? "");
  const [meetingNote, setMeetingNote] = useState("");
  const [endorseTarget, setEndorseTarget] = useState(
    data.candidateOptions[0]
      ? `${data.candidateOptions[0].targetKind}:${data.candidateOptions[0].targetId}`
      : ""
  );
  const [endorseStance, setEndorseStance] = useState<"support" | "oppose">("support");
  const [endorseNote, setEndorseNote] = useState("");
  const [commitTargetId, setCommitTargetId] = useState("");
  const [commitTargetName, setCommitTargetName] = useState("");
  const [commitIssue, setCommitIssue] = useState(priorityIssues[0]?.id ?? "");
  const [commitConditions, setCommitConditions] = useState("");
  const [eventKind, setEventKind] = useState("petition");
  const [eventTitle, setEventTitle] = useState("");
  const [eventDescription, setEventDescription] = useState("");
  const [eventIssue, setEventIssue] = useState(priorityIssues[0]?.id ?? "");
  const [eventDuration, setEventDuration] = useState("2");
  const [eventRegions, setEventRegions] = useState<string[]>([]);
  const [paidPromotion, setPaidPromotion] = useState(false);

  const relevantBills = [
    ...data.billOptions.filter((bill) => bill.relevant),
    ...data.billOptions.filter((bill) => !bill.relevant),
  ].slice(0, 10);

  function toggleRegion(regionId: string) {
    setEventRegions((current) =>
      current.includes(regionId)
        ? current.filter((row) => row !== regionId)
        : current.length < 6
          ? [...current, regionId]
          : current
    );
  }

  return (
    <section className="lr-card lr-card-pad">
      <h2 className="lr-section-title">Leadership action desk</h2>
      <p className="lr-meta mt-1">
        Each action spends 1 of your actions and organizational capacity. Outcomes depend on
        priorities, relationships and funding.
      </p>

      <div className="mt-4 border-t border-[var(--lr-divider)] pt-4">
        <h3 className="text-base font-semibold">Legislative advocacy</h3>
        {relevantBills.length === 0 ? (
          <p className="mt-1 text-sm text-[var(--lr-muted)]">
            No active or recently enacted bills are available to evaluate.
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            {relevantBills.map((bill) => (
              <article key={bill.id} className="rounded border border-[var(--lr-divider)] p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{bill.title}</p>
                    <p className="mt-0.5 text-xs text-[var(--lr-muted)]">
                      {bill.sponsorName} · {modeLabel(bill.status)} ·{" "}
                      {bill.issues.join(", ") || "General legislation"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="lr-status">{stanceLabel(bill.stance)}</span>
                    {bill.relevant ? (
                      <span className="lr-status lr-status-accent">Priority bill</span>
                    ) : null}
                  </div>
                </div>
                {bill.summary ? (
                  <p className="mt-1 text-xs leading-relaxed text-[var(--lr-muted)]">
                    {bill.summary}
                  </p>
                ) : null}
                <button
                  type="button"
                  className="lr-btn lr-btn-sm mt-2"
                  disabled={busy}
                  onClick={() =>
                    void postAction(
                      { action: "bill_advocacy", billId: bill.id },
                      `Advocacy recorded on "${bill.title}" as ${stanceLabel(bill.stance).toLowerCase()}.`
                    )
                  }
                >
                  Advocate organization&apos;s position
                </button>
              </article>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 grid gap-4 border-t border-[var(--lr-divider)] pt-4 md:grid-cols-2">
        <form
          className="rounded border border-[var(--lr-divider)] p-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!meetingTarget) return;
            const [targetKind, targetId] = meetingTarget.split(":");
            const ok = await postAction(
              {
                action: "meeting",
                targetKind,
                targetId,
                issueId: meetingIssue || undefined,
                note: meetingNote || undefined,
              },
              "Meeting recorded and relationship updated."
            );
            if (ok) setMeetingNote("");
          }}
        >
          <h3 className="text-sm font-semibold">Meet an official</h3>
          {data.officialOptions.length === 0 ? (
            <p className="mt-1 text-xs text-[var(--lr-muted)]">
              No legislative contacts are available yet. Legislative sponsors and previous meetings
              create contacts.
            </p>
          ) : (
            <>
              <label className="mt-2 block text-xs text-[var(--lr-muted)]">
                Official
                <select
                  className="lr-select mt-1 w-full"
                  value={meetingTarget}
                  onChange={(event) => setMeetingTarget(event.target.value)}
                >
                  <option value="">Choose an official</option>
                  {data.officialOptions.map((official) => (
                    <option
                      key={`${official.targetKind}:${official.targetId}`}
                      value={`${official.targetKind}:${official.targetId}`}
                    >
                      {official.name} ({official.role}, relationship{" "}
                      {official.relationshipScore >= 0 ? "+" : ""}
                      {official.relationshipScore})
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-2 block text-xs text-[var(--lr-muted)]">
                Issue
                <select
                  className="lr-select mt-1 w-full"
                  value={meetingIssue}
                  onChange={(event) => setMeetingIssue(event.target.value)}
                >
                  {priorityIssues.map((issue) => (
                    <option key={issue.id} value={issue.id}>
                      {issue.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-2 block text-xs text-[var(--lr-muted)]">
                Note (optional)
                <input
                  className="lr-input mt-1 w-full"
                  value={meetingNote}
                  maxLength={400}
                  onChange={(event) => setMeetingNote(event.target.value)}
                />
              </label>
              <button
                type="submit"
                className="lr-btn lr-btn-primary lr-btn-sm mt-2"
                disabled={busy || !meetingTarget}
              >
                Request meeting (1 action, 6 capacity)
              </button>
            </>
          )}
        </form>

        <form
          className="rounded border border-[var(--lr-divider)] p-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!endorseTarget) return;
            const [targetKind, targetId] = endorseTarget.split(":");
            const ok = await postAction(
              {
                action: "endorsement",
                targetKind,
                targetId,
                stance: endorseStance,
                note: endorseNote || undefined,
              },
              "Endorsement recorded."
            );
            if (ok) setEndorseNote("");
          }}
        >
          <h3 className="text-sm font-semibold">Candidate endorsement</h3>
          <p className="mt-1 text-xs text-[var(--lr-muted)]">
            An endorsement requires an active membership or a relationship score of at least 5.
          </p>
          {data.candidateOptions.length === 0 ? (
            <p className="mt-2 text-xs text-[var(--lr-muted)]">
              No candidate has earned an endorsement yet. Meet officials or recruit members first.
            </p>
          ) : (
            <>
              <label className="mt-2 block text-xs text-[var(--lr-muted)]">
                Candidate
                <select
                  className="lr-select mt-1 w-full"
                  value={endorseTarget}
                  onChange={(event) => setEndorseTarget(event.target.value)}
                >
                  {data.candidateOptions.map((candidate) => (
                    <option
                      key={`${candidate.targetKind}:${candidate.targetId}`}
                      value={`${candidate.targetKind}:${candidate.targetId}`}
                    >
                      {candidate.name} - {candidate.basis}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-2 block text-xs text-[var(--lr-muted)]">
                Position
                <select
                  className="lr-select mt-1 w-full"
                  value={endorseStance}
                  onChange={(event) => setEndorseStance(event.target.value as "support" | "oppose")}
                >
                  <option value="support">Support</option>
                  <option value="oppose">Oppose</option>
                </select>
              </label>
              <label className="mt-2 block text-xs text-[var(--lr-muted)]">
                Note (optional)
                <input
                  className="lr-input mt-1 w-full"
                  value={endorseNote}
                  maxLength={400}
                  onChange={(event) => setEndorseNote(event.target.value)}
                />
              </label>
              <button
                type="submit"
                className="lr-btn lr-btn-primary lr-btn-sm mt-2"
                disabled={busy || !endorseTarget}
              >
                Record endorsement (1 action, 10 capacity)
              </button>
            </>
          )}
        </form>
      </div>

      <form
        className="mt-4 rounded border border-[var(--lr-divider)] p-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const ok = await postAction(
            {
              action: "policy_commitment",
              targetId: commitTargetId || undefined,
              targetName:
                commitTargetName.trim() ||
                data.officialOptions.find((official) => official.targetId === commitTargetId)
                  ?.name ||
                "Government",
              issueId: commitIssue || undefined,
              conditions: commitConditions,
            },
            "Conditional policy commitment recorded."
          );
          if (ok) {
            setCommitConditions("");
            setCommitTargetName("");
          }
        }}
      >
        <h3 className="text-sm font-semibold">Negotiated policy commitment</h3>
        <p className="mt-1 text-xs text-[var(--lr-muted)]">
          Record the conditions attached to support. Commitments expire and can be reconsidered when
          conditions or the government change.
        </p>
        <div className="mt-2 grid gap-2 md:grid-cols-3">
          <label className="text-xs text-[var(--lr-muted)]">
            Official or institution (optional)
            <select
              className="lr-select mt-1 w-full"
              value={commitTargetId}
              onChange={(event) => {
                setCommitTargetId(event.target.value);
                const foundOfficial = data.officialOptions.find(
                  (official) => official.targetId === event.target.value
                );
                if (foundOfficial) setCommitTargetName(foundOfficial.name);
              }}
            >
              <option value="">Government or public record</option>
              {data.officialOptions.map((official) => (
                <option
                  key={`commit-${official.targetKind}:${official.targetId}`}
                  value={official.targetId}
                >
                  {official.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-[var(--lr-muted)]">
            Target name
            <input
              className="lr-input mt-1 w-full"
              value={commitTargetName}
              maxLength={120}
              placeholder="Official or institution"
              onChange={(event) => setCommitTargetName(event.target.value)}
            />
          </label>
          <label className="text-xs text-[var(--lr-muted)]">
            Issue
            <select
              className="lr-select mt-1 w-full"
              value={commitIssue}
              onChange={(event) => setCommitIssue(event.target.value)}
            >
              {priorityIssues.map((issue) => (
                <option key={issue.id} value={issue.id}>
                  {issue.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="mt-2 block text-xs text-[var(--lr-muted)]">
          Conditions
          <textarea
            className="lr-textarea mt-1 min-h-16 w-full"
            value={commitConditions}
            minLength={10}
            maxLength={500}
            required
            onChange={(event) => setCommitConditions(event.target.value)}
          />
        </label>
        <button
          type="submit"
          className="lr-btn lr-btn-primary lr-btn-sm mt-2"
          disabled={busy || commitConditions.trim().length < 10}
        >
          Record commitment (1 action, 8 capacity)
        </button>
      </form>

      <form
        className="mt-4 rounded border border-[var(--lr-divider)] p-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const ok = await postAction(
            {
              action: "create_event",
              kind: eventKind,
              title: eventTitle,
              description: eventDescription,
              issueId: eventIssue || undefined,
              durationTurns: Number(eventDuration),
              regionIds: eventRegions.length > 0 ? eventRegions : undefined,
              paidPromotion,
            },
            "Civic event scheduled."
          );
          if (ok) {
            setEventTitle("");
            setEventDescription("");
            setPaidPromotion(false);
          }
        }}
      >
        <h3 className="text-sm font-semibold">Organize a civic event</h3>
        <p className="mt-1 text-xs text-[var(--lr-muted)]">
          Events cost organizing capacity and may need a permit under the operative civil liberties
          rules. A protest or campaign is only listed as happening after it is scheduled and
          processed.
        </p>
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          <label className="text-xs text-[var(--lr-muted)]">
            Event type
            <select
              className="lr-select mt-1 w-full"
              value={eventKind}
              onChange={(event) => setEventKind(event.target.value)}
            >
              {EVENT_KINDS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-[var(--lr-muted)]">
            Duration in turns
            <input
              className="lr-input mt-1 w-full"
              type="number"
              min={1}
              max={8}
              value={eventDuration}
              onChange={(event) => setEventDuration(event.target.value)}
            />
          </label>
          <label className="text-xs text-[var(--lr-muted)] md:col-span-2">
            Title
            <input
              className="lr-input mt-1 w-full"
              value={eventTitle}
              minLength={5}
              maxLength={140}
              required
              onChange={(event) => setEventTitle(event.target.value)}
            />
          </label>
          <label className="text-xs text-[var(--lr-muted)] md:col-span-2">
            Public description
            <textarea
              className="lr-textarea mt-1 min-h-16 w-full"
              value={eventDescription}
              maxLength={900}
              onChange={(event) => setEventDescription(event.target.value)}
            />
          </label>
          <label className="text-xs text-[var(--lr-muted)]">
            Issue
            <select
              className="lr-select mt-1 w-full"
              value={eventIssue}
              onChange={(event) => setEventIssue(event.target.value)}
            >
              {priorityIssues.map((issue) => (
                <option key={issue.id} value={issue.id}>
                  {issue.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 pt-5 text-xs">
            <input
              type="checkbox"
              checked={paidPromotion}
              onChange={(event) => setPaidPromotion(event.target.checked)}
            />
            Paid promotion from the organization treasury
          </label>
        </div>
        {data.regions.length > 0 ? (
          <details className="mt-2">
            <summary className="cursor-pointer text-xs font-semibold">
              Target regions (optional, defaults to organization regions)
            </summary>
            <div className="mt-2 grid max-h-40 gap-1 overflow-y-auto sm:grid-cols-3">
              {data.regions.map((region) => (
                <label key={region.id} className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={eventRegions.includes(region.id)}
                    onChange={() => toggleRegion(region.id)}
                  />
                  {region.name}
                </label>
              ))}
            </div>
          </details>
        ) : null}
        <button
          type="submit"
          className="lr-btn lr-btn-primary lr-btn-sm mt-3"
          disabled={busy || eventTitle.trim().length < 5}
        >
          Schedule event
        </button>
      </form>
    </section>
  );
}

function MediaDeskPanel({
  data,
  busy,
  postAction,
}: {
  data: ProfileResponse;
  busy: boolean;
  postAction: (payload: Record<string, unknown>, successMessage: string) => Promise<boolean>;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [billId, setBillId] = useState("");
  const outlet = data.outletState;
  if (!outlet) return null;
  const editorialBillOptions = data.billOptions.filter((bill) => bill.relevant).slice(0, 8);

  return (
    <section className="lr-card lr-card-pad">
      <h2 className="lr-section-title">Newsroom</h2>
      <p className="lr-meta mt-1">
        {outlet.ownership} · {formatLorsainNumber(outlet.audienceSize)} readers · Credibility{" "}
        {formatLorsainNumber(outlet.credibility)} / 100 · Licence {modeLabel(outlet.licenseStatus)}
      </p>
      <p className="mt-1 text-xs text-[var(--lr-muted)]">
        Reach: {outlet.reach.join(", ") || "Nationwide"} · Reports per turn {outlet.reportsPerTurn}{" "}
        · Editorials this turn {outlet.editorialPostsThisTurn} of {outlet.allowedEditorialsThisTurn}{" "}
        · Editorial capacity {formatLorsainNumber(outlet.editorialCapacity)} / 100
      </p>

      {data.viewer?.isLeader ? (
        outlet.canPublishEditorial ? (
          <form
            className="mt-3 rounded border border-[var(--lr-divider)] p-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const ok = await postAction(
                {
                  action: "editorial",
                  title,
                  body,
                  billId: billId || undefined,
                },
                "Editorial published to the Chronicle."
              );
              if (ok) {
                setTitle("");
                setBody("");
                setBillId("");
              }
            }}
          >
            <h3 className="text-sm font-semibold">Publish an editorial</h3>
            <p className="mt-1 text-xs text-[var(--lr-muted)]">
              Editorials are labeled as the outlet&apos;s view, not factual reporting. Each costs 2
              actions, 25 editorial capacity and is limited per turn. Money cannot buy extra
              editorials.
            </p>
            <label className="mt-2 block text-xs text-[var(--lr-muted)]">
              Headline
              <input
                className="lr-input mt-1 w-full"
                value={title}
                minLength={5}
                maxLength={140}
                required
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="mt-2 block text-xs text-[var(--lr-muted)]">
              Editorial text
              <textarea
                className="lr-textarea mt-1 min-h-24 w-full"
                value={body}
                minLength={40}
                maxLength={1400}
                required
                onChange={(event) => setBody(event.target.value)}
              />
            </label>
            {editorialBillOptions.length > 0 ? (
              <label className="mt-2 block text-xs text-[var(--lr-muted)]">
                Respond to a recorded bill (optional)
                <select
                  className="lr-select mt-1 w-full"
                  value={billId}
                  onChange={(event) => setBillId(event.target.value)}
                >
                  <option value="">No specific bill</option>
                  {editorialBillOptions.map((bill) => (
                    <option key={bill.id} value={bill.id}>
                      {bill.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button
              type="submit"
              className="lr-btn lr-btn-primary lr-btn-sm mt-2"
              disabled={busy || title.trim().length < 5 || body.trim().length < 40}
            >
              Publish editorial (2 actions)
            </button>
          </form>
        ) : (
          <p className="mt-3 text-xs text-[var(--lr-muted)]">
            {outlet.blockedReason ??
              "An editorial can be published when the outlet is active, you lead it, newsroom capacity is at least 25 and the per-turn editorial limit is not reached."}
          </p>
        )
      ) : null}

      {!data.viewer?.isLeader ? (
        <p className="mt-3 text-xs text-[var(--lr-muted)]">
          Only the outlet&apos;s designated leader can publish editorials. Reporting is produced
          from persisted simulation records each turn.
        </p>
      ) : null}

      {data.mediaPosts.length > 0 ? (
        <div className="mt-4 border-t border-[var(--lr-divider)] pt-3">
          <p className="lr-label">Recent published work</p>
          <div className="mt-2 divide-y divide-[var(--lr-divider)]">
            {data.mediaPosts.slice(0, 10).map((post) => (
              <article key={post.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`lr-status ${post.newsKind === "editorial" ? "lr-status-warning" : "lr-status-accent"}`}
                  >
                    {post.newsKind === "editorial" ? "Editorial" : "Report"}
                  </span>
                  {post.turn ? (
                    <span className="text-xs text-[var(--lr-muted)]">Turn {post.turn}</span>
                  ) : null}
                </div>
                <h3 className="mt-1.5 text-base font-semibold leading-snug">
                  <Link href={`/news/${post.id}`} className="hover:text-[var(--lr-accent-ink)]">
                    {post.title}
                  </Link>
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[var(--lr-muted)]">
                  {post.content}
                </p>
              </article>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
