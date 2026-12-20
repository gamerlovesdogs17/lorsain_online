"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { PartyPoliticsSnapshot } from "@/lib/countries/ter/politics/partyPolitics";
import type { ContestSnapshot } from "@/lib/countries/ter/politics/contests";
import { PlatformEditor } from "@/components/politics/PlatformEditor";
import { LocalTime } from "@/components/time/LocalTime";
import { formatPercent } from "@/lib/ui/numbers";

function ContestCard({ contest, linkHref }: { contest: ContestSnapshot; linkHref?: string }) {
  return (
    <div className="rounded-lg border border-[var(--lr-card-border)] bg-[var(--lr-surface-subtle)] p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="font-medium">
          {contest.kind === "national_chair"
            ? "National chair contest"
            : `${contest.caucusName ?? "Faction"} chair contest`}
        </div>
        <div className="text-xs text-[var(--lr-muted)]">
          Closes turn {contest.endTurn} · {contest.totalNppElectorate} NPP voters
        </div>
      </div>
      {contest.candidates.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--lr-muted)]">
          No candidates have entered this contest.
        </p>
      ) : (
        <div className="lr-table-wrap mt-2">
          <table className="lr-table">
            <thead>
              <tr>
                <th scope="col">Candidate</th>
                {contest.supportBasis === "votes" ? (
                  <>
                    <th scope="col" className="text-right">
                      Vote share
                    </th>
                    <th scope="col" className="text-right">
                      Weighted votes
                    </th>
                  </>
                ) : (
                  <>
                    <th scope="col" className="text-right">
                      Position estimate
                    </th>
                    <th scope="col" className="text-right">
                      Closest NPPs
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {contest.candidates.map((candidate) => (
                <tr key={candidate.characterId}>
                  <th scope="row">{candidate.name}</th>
                  <td className="text-right tabular-nums">
                    {formatPercent(candidate.supportShare, 1)}
                  </td>
                  <td className="text-right tabular-nums">
                    {contest.supportBasis === "votes"
                      ? Math.round(candidate.voteWeight * 10) / 10
                      : candidate.topChoiceNpcs}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-[var(--lr-muted)]">
            {contest.supportBasis === "votes"
              ? `${contest.votesCast} ${contest.votesCast === 1 ? "ballot" : "ballots"} recorded so far.`
              : "No votes are recorded yet. The estimate uses known policy positions and leaves out politicians whose positions are unknown."}
          </p>
        </div>
      )}
      {linkHref ? (
        <Link href={linkHref} className="lr-link mt-2 inline-block text-xs font-semibold">
          Open contest page
        </Link>
      ) : null}
    </div>
  );
}

export function PartyPoliticsPanel({
  countryCode,
  partyId,
}: {
  countryCode: string;
  partyId: string;
}) {
  const [snapshot, setSnapshot] = useState<PartyPoliticsSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/country/${countryCode}/parties/${partyId}/platform`, {
        cache: "no-store",
      });
      if (!res.ok) {
        setError("The party platform could not be loaded.");
        return;
      }
      setSnapshot((await res.json()) as PartyPoliticsSnapshot);
    } catch {
      setError("The party platform could not be loaded.");
    }
  }, [countryCode, partyId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <div className="lr-empty">{error}</div>;
  if (!snapshot) {
    return <div className="lr-empty">Loading party platform and internal politics...</div>;
  }
  const endpoint = `/api/country/${countryCode}/parties/${partyId}/platform`;

  return (
    <div className="space-y-5">
      <section className="lr-card lr-card-pad">
        <div className="lr-row">
          <div>
            <h2 className="lr-section-title">Party rule and institutions</h2>
            <p className="lr-meta mt-1">
              {snapshot.rule?.description ?? "Party rules are unavailable."}
            </p>
          </div>
          <span
            className="rounded-full px-3 py-1 text-xs font-semibold text-white"
            style={{ background: snapshot.color }}
          >
            {snapshot.abbreviation}
          </span>
        </div>
        {snapshot.rule ? (
          <dl className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <dt className="lr-label">Organization</dt>
              <dd className="mt-1 text-sm">{snapshot.rule.organizationStructure}</dd>
            </div>
            <div>
              <dt className="lr-label">Internal leadership</dt>
              <dd className="mt-1 text-sm">{snapshot.rule.leadershipRule}</dd>
            </div>
            <div>
              <dt className="lr-label">Presidential and Assembly nomination rule</dt>
              <dd className="mt-1 text-sm">
                {snapshot.rule.nominationRule} Chair contests follow the party&apos;s internal rules
                and stay separate from presidential and Assembly nominations.
              </dd>
            </div>
            <div>
              <dt className="lr-label">Nomination weights</dt>
              <dd className="mt-1 text-sm">
                Member weight {snapshot.rule.memberWeight}
                {snapshot.rule.affiliateWeight > 0
                  ? ` · affiliate union weight ${snapshot.rule.affiliateWeight}`
                  : ""}
                {snapshot.rule.caucusEndorsementThreshold !== null
                  ? ` · caucus endorsement threshold ${Math.round(snapshot.rule.caucusEndorsementThreshold * 100)}%`
                  : ""}
                {snapshot.rule.supporterParticipation
                  ? " · registered supporters participate in Assembly nominations"
                  : ""}
                {snapshot.rule.conventionDelegates
                  ? " · convention delegates decide nominations"
                  : ""}
                {snapshot.rule.provincialDelegateWeighting
                  ? " · provincial weighted delegates in nominations"
                  : ""}
                {snapshot.rule.directMemberBallot ? " · direct member nomination ballot" : ""}
              </dd>
            </div>
          </dl>
        ) : null}
      </section>

      <section className="lr-card lr-card-pad">
        <PlatformEditor
          issues={snapshot.issues}
          positions={snapshot.positions}
          canEdit={snapshot.viewerCanEdit}
          endpoint={endpoint}
          onSaved={(positions) => {
            setSnapshot((current) => (current ? { ...current, positions } : current));
            void load();
          }}
          subheading={
            snapshot.viewerCanEdit ? (
              "You are the party chair. Revisions update the party profile and how NPC politicians judge its positions."
            ) : snapshot.platformUpdatedAt ? (
              <>
                Last revised{" "}
                <LocalTime value={snapshot.platformUpdatedAt} options={{ dateStyle: "medium" }} />
                {snapshot.platformUpdatedByName ? ` by ${snapshot.platformUpdatedByName}` : ""}
                {" · revision "}
                {snapshot.platformRevision}
              </>
            ) : (
              "No chair revision is recorded. Only the party chair may revise the platform."
            )
          }
        />
      </section>

      <section className="lr-card lr-card-pad">
        <div className="lr-row">
          <div>
            <h2 className="lr-section-title">Faction comparison</h2>
            <p className="lr-meta mt-1">
              Agreement measures distance from the current party platform across all 16 issues.
            </p>
          </div>
          <Link href="/factions" className="lr-btn lr-btn-sm">
            Faction directory
          </Link>
        </div>
        {snapshot.factions.length === 0 ? (
          <div className="lr-empty mt-4">No factions have been organized in this party yet.</div>
        ) : (
          <div className="lr-table-wrap mt-4">
            <table className="lr-table">
              <thead>
                <tr>
                  <th scope="col">Faction</th>
                  <th scope="col">Chair</th>
                  <th scope="col" className="text-right">
                    Members
                  </th>
                  <th scope="col" className="text-right">
                    Influence
                  </th>
                  <th scope="col" className="text-right">
                    Agreement
                  </th>
                </tr>
              </thead>
              <tbody>
                {snapshot.factions.map((faction) => (
                  <tr key={faction.id}>
                    <th scope="row">
                      <span className="flex items-center gap-2 font-medium">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ background: faction.color }}
                        />
                        <Link href={`/factions/${faction.slug}`} className="lr-link">
                          {faction.name}
                        </Link>
                      </span>
                    </th>
                    <td>{faction.chairName ?? "Vacant"}</td>
                    <td className="text-right tabular-nums">{faction.members.total}</td>
                    <td className="text-right tabular-nums">{faction.organizationInfluence}</td>
                    <td className="text-right tabular-nums">{faction.agreement}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="lr-card lr-card-pad">
        <h2 className="lr-section-title">Recent party activity</h2>
        <p className="lr-meta mt-1">
          Organizing, candidacies, votes and commitments recorded by party politicians.
        </p>
        {snapshot.recentActivity.length === 0 ? (
          <div className="lr-empty mt-4">
            No recent political activity is recorded for this party.
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--lr-divider)]">
            {snapshot.recentActivity.map((item) => (
              <li key={item.id} className="py-2.5 text-sm first:pt-0 last:pb-0">
                <span className="text-xs tabular-nums text-[var(--lr-muted)]">
                  Turn {item.turn}
                </span>{" "}
                <span className="font-medium">{item.actorName}</span>: {item.summary}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="lr-card lr-card-pad">
        <h2 className="lr-section-title">Internal leadership contests</h2>
        <p className="lr-meta mt-1">
          Recorded votes decide each contest. Before voting starts, the estimate ranks declared
          candidates by known policy positions. Politicians with unknown positions are left out.
        </p>
        <div className="mt-4 space-y-3">
          {snapshot.nationalContest ? (
            <ContestCard
              contest={snapshot.nationalContest}
              linkHref={`/country/${countryCode}/parties/${partyId}?tab=elections`}
            />
          ) : null}
          {snapshot.caucusContests.map((contest) => (
            <ContestCard
              key={contest.electionId}
              contest={contest}
              linkHref={contest.caucusSlug ? `/factions/${contest.caucusSlug}` : undefined}
            />
          ))}
          {!snapshot.nationalContest && snapshot.caucusContests.length === 0 ? (
            <div className="lr-empty">No internal leadership contests are open right now.</div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
