"use client";

import React from "react";
import Link from "next/link";
import { PartySection } from "./ElectionDetailComponents";
import type { ElectionDetail, PartyGroup } from "./ElectionDetailTypes";
import { countryHasFeature } from "@/lib/countries/rules/countryFeatures";
import { isTerenaCountry } from "@/lib/countries/ter/countryId";
import { TerenaElectionMap } from "./TerenaElectionMap";

interface UpcomingElectionViewProps {
  election: ElectionDetail;
  electionId: string;
  activeParties: PartyGroup[];
  canEnter: boolean;
  actionLoading: boolean;
  /** Candidates advancing per party (server-resolved). See ElectionDetail. */
  advancingCount: number;
  onEnter: () => void;
  onRemoveSuccess: () => void;
}

function officeLabel(electionType: string): string {
  if (electionType === "president" || electionType === "special_president") {
    return "President of the Republic";
  }
  if (electionType === "terAssembly" || electionType === "special_terAssembly") {
    return "National Assembly";
  }
  if (electionType === "governor") return "Provincial Governor";
  return "Public office";
}

export function UpcomingElectionView({
  election,
  electionId,
  activeParties,
  canEnter,
  advancingCount,
  onRemoveSuccess,
}: UpcomingElectionViewProps) {
  const terena = isTerenaCountry(election.countryId);
  const candidates = activeParties.flatMap((group) => group.candidates);
  const myCandidacy = candidates.find((candidate) => candidate.isYou);
  const candidateStatus = myCandidacy
    ? "Declared candidate"
    : !election.myCharId
      ? "Sign in with a Terena character"
      : canEnter
        ? "Eligible to enter"
        : "Not in this race";
  const hasMap = terena;
  const guide = (
    <section
      className="rounded-xl border border-card-border bg-card p-4"
      aria-labelledby="race-guide-heading"
    >
      <p className="lr-label text-muted">Race guide</p>
      <h2 id="race-guide-heading" className="mt-1 text-body font-semibold text-foreground">
        {officeLabel(election.electionType)}
      </h2>
      <dl className="mt-3 text-body-sm">
        <div className="flex items-baseline justify-between gap-3 border-b border-card-border py-2">
          <dt className="text-muted">Candidates declared</dt>
          <dd className="font-semibold tabular-nums">{candidates.length}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 border-b border-card-border py-2">
          <dt className="text-muted">Parties with candidates</dt>
          <dd className="font-semibold tabular-nums">{activeParties.length}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 border-b border-card-border py-2">
          <dt className="text-muted">Your status</dt>
          <dd className="text-right font-semibold">{candidateStatus}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-2">
          <dt className="text-muted">Ballot</dt>
          <dd className="text-right font-semibold">
            {terena &&
            (election.electionType === "president" || election.electionType === "special_president")
              ? "National ranked-choice"
              : "Terena public contest"}
          </dd>
        </div>
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href="/guides/running-for-office"
          className="inline-flex items-center rounded-lg border border-card-border bg-card-elevated px-3 py-1.5 text-body-sm font-medium text-foreground transition-colors hover:bg-card"
        >
          How to run
        </Link>
        <Link
          href="/wiki/reference-offices"
          className="inline-flex items-center rounded-lg border border-card-border bg-card-elevated px-3 py-1.5 text-body-sm font-medium text-foreground transition-colors hover:bg-card"
        >
          Office powers
        </Link>
        <Link
          href={`/elections/${election.id}/forecast`}
          className="inline-flex items-center rounded-lg border border-card-border bg-card-elevated px-3 py-1.5 text-body-sm font-medium text-foreground transition-colors hover:bg-card"
        >
          Forecast league
        </Link>
        <Link
          href="/campaign-manager"
          className="inline-flex items-center rounded-lg border border-card-border bg-card-elevated px-3 py-1.5 text-body-sm font-medium text-foreground transition-colors hover:bg-card"
        >
          Campaign manager
        </Link>
      </div>
    </section>
  );

  return (
    <div className="space-y-4">
      {/* Previous results card, only when a prior cycle completed */}
      {election.prevElectionId && (
        <div className="rounded-xl border border-card-border bg-card p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-body font-medium">Previous election results</p>
            <p className="text-body-sm text-muted mt-0.5">
              View how this race concluded last cycle
            </p>
          </div>
          <Link
            href={`/elections/${election.prevElectionId}`}
            className="shrink-0 rounded-lg border border-card-border bg-card-elevated px-3 py-1.5 text-body text-muted hover:text-foreground hover:bg-card-elevated/80 transition-colors"
          >
            View results
          </Link>
        </div>
      )}

      {hasMap ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <TerenaElectionMap
            electionType={election.electionType}
            state={election.state}
            regionName={election.regionName}
          />
          {guide}
        </div>
      ) : (
        guide
      )}

      <section aria-labelledby="declared-candidates-heading">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="declared-candidates-heading" className="text-body font-semibold text-foreground">
            Declared candidates
          </h2>
          <span className="text-body-sm text-muted tabular-nums">{candidates.length} declared</span>
        </div>
        {activeParties.length > 0 ? (
          <div className="space-y-4">
            {activeParties.map((group) => (
              <PartySection
                key={group.partyId}
                group={group}
                inPrimary={false}
                snapshots={[]}
                isAdmin={election.isAdmin}
                electionId={electionId}
                isEnded={false}
                onRemoveSuccess={onRemoveSuccess}
                isPresident={
                  !countryHasFeature("ruUi", election.countryId) &&
                  election.electionType === "president"
                }
                advancingCount={advancingCount}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-card-border bg-card p-6 text-center">
            <p className="text-body font-medium text-foreground">
              No candidates have declared yet.
            </p>
            <p className="mx-auto mt-1 max-w-md text-body-sm text-muted">
              Candidates can enter once the primary opens. Prepare your campaign, read how the race
              works, or follow the forecast in the meantime.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                href="/guides/running-for-office"
                className="rounded-lg border border-card-border bg-card-elevated px-3 py-1.5 text-body-sm font-medium text-foreground hover:bg-card"
              >
                How to run
              </Link>
              <Link
                href="/campaign-manager"
                className="rounded-lg border border-card-border bg-card-elevated px-3 py-1.5 text-body-sm font-medium text-foreground hover:bg-card"
              >
                Campaign manager
              </Link>
              <Link
                href={`/elections/${election.id}/forecast`}
                className="rounded-lg border border-card-border bg-card-elevated px-3 py-1.5 text-body-sm font-medium text-foreground hover:bg-card"
              >
                Forecast league
              </Link>
            </div>
          </div>
        )}
      </section>

      {countryHasFeature("usUi", election.countryId) &&
        election.electionType === "president" &&
        election.myCharId && (
          <p className="text-body text-muted">
            You can still build Campaign Presence on this page before the primary opens.
          </p>
        )}
    </div>
  );
}
