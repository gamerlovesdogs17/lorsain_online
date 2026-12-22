"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  formatLorsain,
  formatLorsainCompact,
  formatLorsainNumber,
} from "@/lib/currency/lorsainCurrency";
import {
  ADVOCACY_LABELS,
  EVENT_KINDS,
  EVENT_STATUS_LABELS,
  PERMIT_LABELS,
  alignmentLabel,
  modeLabel,
  stanceLabel,
  type ProfileResponse,
} from "./profileShared";
import { ContributionBox, CorporateContributionBox } from "./ContributionForms";
import { LeaderActions } from "./LeaderActions";
import { LeaderTitleForm } from "./LeaderTitleForm";
import { MediaDeskPanel } from "./MediaDeskPanel";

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
