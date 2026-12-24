"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FactionDetail } from "@/lib/countries/ter/politics/factions";
import { CANON_ISSUES } from "@/lib/countries/ter/politics/rules";
import { PlatformEditor } from "@/components/politics/PlatformEditor";
import { FACTIONS_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { OfficeholderPortrait } from "@/components/OfficeholderPortrait";
import { PortraitNoticeLink } from "@/components/portraits/PortraitNoticeLink";
import { useConfirmDialog } from "@/hooks/useConfirmDialog";
import { LocalTime } from "@/components/time/LocalTime";
import { formatPercent } from "@/lib/ui/numbers";

export function FactionDetailClient({ initial }: { initial: FactionDetail }) {
  const router = useRouter();
  const { confirm, dialog: confirmDialogNode } = useConfirmDialog();
  const [detail, setDetail] = useState(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDetail(initial);
  }, [initial]);

  const membersUrl = `/api/country/TER/parties/${detail.party.sequentialId}/caucuses/${detail.slug}/members`;
  const platformUrl = `/api/country/TER/parties/${detail.party.sequentialId}/caucuses/${detail.slug}/platform`;

  async function refresh() {
    try {
      const res = await fetch(`/api/country/ter/factions/${detail.slug}`, { cache: "no-store" });
      if (res.ok) setDetail((await res.json()) as FactionDetail);
    } catch {
      // Keep the current snapshot; router.refresh will retry.
    }
    router.refresh();
  }

  async function handleJoin() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(membersUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberType: "character" }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not join this faction.");
        return;
      }
      setMessage(`You joined ${detail.name}.`);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleLeave() {
    if (!detail.viewer.characterId) return;
    const confirmed = await confirm({
      title: `Leave ${detail.name}`,
      message: "You can join again while no other faction holds your membership.",
      confirmLabel: "Leave faction",
      destructive: true,
    });
    if (!confirmed) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`${membersUrl}/${detail.viewer.characterId}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not leave this faction.");
        return;
      }
      setMessage(`You left ${detail.name}.`);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const contest = detail.contests[0] ?? null;
  const caucusUrl = `/country/TER/parties/${detail.party.sequentialId}?tab=caucuses&caucus=${detail.slug}`;

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker={`${detail.party.name} · ${detail.party.rule?.label ?? "Faction"}`}
          title={detail.name}
          lede={detail.description}
          emblem="parties"
          tabs={FACTIONS_NAV}
          tabLabel="Factions and parties"
          stats={[
            { label: "Party", value: detail.party.name },
            { label: "Chair", value: detail.chair.name ?? "Vacant" },
            { label: "NPP members", value: detail.members.npps },
            { label: "Party agreement", value: `${detail.agreementWithParty}%` },
          ]}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/country/TER/parties/${detail.party.sequentialId}?tab=platform`}
                className="lr-btn lr-btn-sm"
              >
                Party headquarters
              </Link>
              <Link href={caucusUrl} className="lr-btn lr-btn-sm">
                Caucus operations
              </Link>
              {detail.viewer.characterId ? (
                detail.viewer.canJoin ? (
                  <button
                    type="button"
                    className="lr-btn lr-btn-sm lr-btn-primary"
                    disabled={busy}
                    onClick={() => void handleJoin()}
                  >
                    {busy ? "Working..." : `Join ${detail.name}`}
                  </button>
                ) : detail.viewer.canLeave ? (
                  <button
                    type="button"
                    className="lr-btn lr-btn-sm"
                    disabled={busy}
                    onClick={() => void handleLeave()}
                  >
                    {busy ? "Working..." : "Leave faction"}
                  </button>
                ) : detail.viewer.isMember ? (
                  <span className="lr-meta text-xs text-white">
                    You are a member{detail.viewer.isChair ? " and the chair" : ""}.
                  </span>
                ) : detail.viewer.isInParty ? (
                  <span className="lr-meta text-xs text-white">
                    You already hold another faction membership in this party.
                  </span>
                ) : (
                  <Link
                    href={`/country/TER/parties/${detail.party.sequentialId}`}
                    className="lr-btn lr-btn-sm"
                  >
                    Join {detail.party.name} to join this faction
                  </Link>
                )
              ) : (
                <Link href="/login" className="lr-btn lr-btn-sm">
                  Sign in with a Terena character to join
                </Link>
              )}
            </div>
          }
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <Link href="/factions" className="lr-link text-sm font-semibold">
            Back to all factions
          </Link>
          <p className="lr-meta text-xs">
            {detail.party.rule?.label ?? "Faction"} · Platform revision {detail.platformRevision}
            {detail.platformUpdatedAt ? (
              <>
                {" · updated "}
                <LocalTime value={detail.platformUpdatedAt} options={{ dateStyle: "medium" }} />
              </>
            ) : null}
          </p>
        </div>
        {message ? (
          <div className="lr-alert lr-alert-success mt-4" role="status">
            {message}
          </div>
        ) : null}
        {error ? (
          <div className="lr-alert lr-alert-error mt-4" role="alert">
            {error}
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] p-3">
          <OfficeholderPortrait
            compact
            role="Faction chair"
            holder={
              detail.chair.name
                ? {
                    name: detail.chair.name,
                    avatarUrl: detail.chair.avatarUrl,
                    href: detail.chair.characterId
                      ? `/character/${detail.chair.characterId}`
                      : undefined,
                  }
                : null
            }
          />
          <PortraitNoticeLink />
        </div>

        <div className="lr-grid lr-grid-4 mt-5">
          <div className="lr-stat">
            <p className="lr-label">Membership</p>
            <p className="lr-stat-value mt-1.5">{detail.members.npps}</p>
            <p className="mt-1.5 text-xs text-[var(--lr-muted)]">
              {detail.members.players} players · {detail.members.npps} NPPs of{" "}
              {detail.partyNppTotal} party NPPs
            </p>
          </div>
          <div className="lr-stat">
            <p className="lr-label">Faction share</p>
            <p className="lr-stat-value mt-1.5">{Math.round(detail.actualShare * 1000) / 10}%</p>
            <p className="mt-1.5 text-xs text-[var(--lr-muted)]">
              Share of the party&apos;s NPP members.
            </p>
          </div>
          <div className="lr-stat">
            <p className="lr-label">Organizational influence</p>
            <p className="lr-stat-value mt-1.5">{detail.organizationInfluence}</p>
            <p className="mt-1.5 text-xs text-[var(--lr-muted)]">
              Calculated from current membership, member activity and chair leadership.
            </p>
          </div>
          <div className="lr-stat">
            <p className="lr-label">Agreement with party</p>
            <p className="lr-stat-value mt-1.5">{detail.agreementWithParty}%</p>
            <p className="mt-1.5 text-xs text-[var(--lr-muted)]">
              Distance across all 16 issues from the current party platform.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-5">
            <section className="lr-card lr-card-pad">
              <div className="mb-4">
                <h2 className="lr-section-title">Platform comparison</h2>
                <p className="lr-meta mt-1">
                  Faction positions sit beside the parent party for comparison.{" "}
                  {detail.viewer.canEditPlatform
                    ? `You may edit this platform as ${detail.viewer.editAuthorityLabel?.toLowerCase()}.`
                    : "The faction chair or party chair may revise it."}
                </p>
              </div>
              <PlatformEditor
                issues={CANON_ISSUES}
                positions={detail.positions}
                comparePositions={detail.party.positions}
                compareLabel={detail.party.abbreviation}
                canEdit={detail.viewer.canEditPlatform}
                endpoint={platformUrl}
                heading={`${detail.name} platform`}
                subheading={
                  detail.viewer.editAuthorityLabel
                    ? `Authority: ${detail.viewer.editAuthorityLabel}`
                    : undefined
                }
                onSaved={() => void refresh()}
              />
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Party rule</h2>
              {detail.party.rule ? (
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  <div>
                    <p className="lr-label">Organization</p>
                    <p className="mt-1 text-sm">{detail.party.rule.organizationStructure}</p>
                  </div>
                  <div>
                    <p className="lr-label">Leadership</p>
                    <p className="mt-1 text-sm">{detail.party.rule.leadershipRule}</p>
                  </div>
                  <div>
                    <p className="lr-label">Nomination</p>
                    <p className="mt-1 text-sm">{detail.party.rule.nominationRule}</p>
                  </div>
                  <div>
                    <p className="lr-label">Authority</p>
                    <p className="mt-1 text-sm">
                      Presidential nomination and internal leadership follow separate rules.
                      National and faction chair contests use the native party ballot. Individual
                      politicians may disagree with the leadership.
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-sm text-[var(--lr-muted)]">
                  Party rule data is unavailable.
                </p>
              )}
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Notable members</h2>
              {detail.notableMembers.length === 0 ? (
                <div className="lr-empty mt-3">No members are recorded in this faction.</div>
              ) : (
                <div className="lr-table-wrap mt-3">
                  <table className="lr-table">
                    <thead>
                      <tr>
                        <th scope="col">Member</th>
                        <th scope="col">Role</th>
                        <th scope="col">Office</th>
                        <th scope="col" className="text-right">
                          Influence
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.notableMembers.map((member, index) => (
                        <tr key={`${member.name}-${index}`}>
                          <th scope="row">{member.name}</th>
                          <td>{member.role}</td>
                          <td>{member.office ?? "-"}</td>
                          <td className="text-right tabular-nums">
                            {member.influence !== null ? member.influence : "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-5">
            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Chair election</h2>
              {contest ? (
                <>
                  <p className="lr-meta mt-1">
                    Voting closes on turn {contest.endTurn}. Eligible NPP members:{" "}
                    {contest.totalNppElectorate}.
                  </p>
                  {contest.candidates.length === 0 ? (
                    <p className="mt-3 text-sm text-[var(--lr-muted)]">
                      No declared candidates yet. Active faction members can enter on the caucus
                      election panel.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {contest.candidates.map((candidate) => (
                        <div
                          key={candidate.characterId}
                          className="flex items-baseline justify-between gap-2 text-sm"
                        >
                          <span className="font-medium">{candidate.name}</span>
                          <span className="tabular-nums text-[var(--lr-muted)]">
                            {contest.supportBasis === "votes"
                              ? `${formatPercent(candidate.supportShare, 1)} of votes`
                              : `${formatPercent(candidate.supportShare, 1)} position estimate`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="mt-3 text-xs text-[var(--lr-muted)]">
                    {contest.supportBasis === "votes"
                      ? "Shares come from recorded weighted votes."
                      : "No votes are recorded yet. The estimate uses known policy positions and leaves out politicians whose positions are unknown."}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-[var(--lr-muted)]">
                  No faction chair election is open. Faction chair contests follow the parent
                  party&apos;s leadership cycle.
                </p>
              )}
              <Link href={caucusUrl} className="lr-link mt-3 inline-block text-sm font-semibold">
                Open caucus elections
              </Link>
            </section>

            {detail.nationalContest ? (
              <section className="lr-card lr-card-pad">
                <h2 className="lr-section-title">Party leadership contest</h2>
                <p className="lr-meta mt-1">
                  {detail.party.name} chair election closes turn {detail.nationalContest.endTurn}.
                </p>
                {detail.nationalContest.candidates.length === 0 ? (
                  <p className="mt-2 text-sm text-[var(--lr-muted)]">No declared candidates yet.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {detail.nationalContest.candidates.map((candidate) => (
                      <div
                        key={candidate.characterId}
                        className="flex items-baseline justify-between gap-2 text-sm"
                      >
                        <span className="font-medium">{candidate.name}</span>
                        <span className="tabular-nums text-[var(--lr-muted)]">
                          {detail.nationalContest?.supportBasis === "votes"
                            ? `${formatPercent(candidate.supportShare, 1)} of votes`
                            : `${formatPercent(candidate.supportShare, 1)} position estimate`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <Link
                  href={`/country/TER/parties/${detail.party.sequentialId}?tab=elections`}
                  className="lr-link mt-3 inline-block text-sm font-semibold"
                >
                  Open party elections
                </Link>
              </section>
            ) : null}

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">How to compete</h2>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-[var(--lr-muted)]">
                <li>Join {detail.party.name}, then join this faction as an active member.</li>
                <li>Declare for faction chair when the election opens.</li>
                <li>
                  Compare platform positions, recruit NPP members as chair and declare for the next
                  chair election.
                </li>
                <li>
                  Winning the chair transfers leadership, platform authority, caucus tax and roster
                  management.
                </li>
              </ol>
            </section>
          </aside>
        </div>
      </div>
      {confirmDialogNode}
    </div>
  );
}
