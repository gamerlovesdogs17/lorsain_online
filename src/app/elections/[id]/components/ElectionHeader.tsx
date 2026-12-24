"use client";

import React from "react";
import Link from "next/link";
import { PhaseTag, electionPageTitle } from "./ElectionDetailHelpers";
import type { ElectionDetail } from "./ElectionDetailTypes";
import { isTerenaPresidentialElection } from "@/lib/countries/ter/electionPresentation";

interface ElectionHeaderProps {
  election: ElectionDetail;
  electionYear: number | null;
  localInPrimary: boolean;
  localIsEnded: boolean;
  localIsUpcoming: boolean;
  canEnter: boolean;
  canWithdraw: boolean;
  actionLoading: boolean;
  onEnter: () => void;
  onWithdraw: () => void;
}

export function ElectionHeader({
  election,
  electionYear,
  localInPrimary,
  localIsEnded,
  localIsUpcoming,
  canEnter,
  canWithdraw,
  actionLoading,
  onEnter,
  onWithdraw,
}: ElectionHeaderProps) {
  const titleText = electionPageTitle(election, electionYear);
  const isTerenaPresidential = isTerenaPresidentialElection(election);

  return (
    <header
      className={
        isTerenaPresidential
          ? "lr-card lr-card-pad mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"
          : "mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"
      }
    >
      <div className="min-w-0">
        {isTerenaPresidential ? (
          <p className="lr-inst-kicker mb-1">Terena Presidential Election</p>
        ) : null}
        <div className="flex items-center flex-wrap gap-3 mb-1">
          <h1
            className={
              isTerenaPresidential
                ? "lr-section-title text-2xl font-bold sm:text-3xl"
                : "text-heading font-bold sm:text-display"
            }
          >
            {titleText}
          </h1>
          <PhaseTag
            inPrimary={localInPrimary}
            isEnded={localIsEnded}
            isUpcoming={localIsUpcoming}
          />
        </div>
        {election.incumbent && election.incumbent.running === false && (
          <p className="text-body text-muted" data-testid="incumbent-not-running">
            Sitting officeholder {election.incumbent.name} ({election.incumbent.party}) is not on
            the ballot
            {election.incumbent.notRunningReason ? `: ${election.incumbent.notRunningReason}` : ""}.
          </p>
        )}
        {election.electionType === "president" && (
          <p className={`${isTerenaPresidential ? "lr-meta" : "text-body text-muted"}`}>
            <Link
              href="/wiki/reference-offices"
              className={
                isTerenaPresidential ? "lr-link" : "text-primary underline-offset-2 hover:underline"
              }
            >
              What the presidency can do
            </Link>
            {" · "}
            <Link
              href="/guides/running-for-office"
              className={
                isTerenaPresidential ? "lr-link" : "text-primary underline-offset-2 hover:underline"
              }
            >
              How to run for president
            </Link>
            {" · "}
            <Link
              href={`/elections/${election.id}/forecast`}
              className={
                isTerenaPresidential ? "lr-link" : "text-primary underline-offset-2 hover:underline"
              }
            >
              Forecast League
            </Link>
          </p>
        )}
        {isTerenaPresidential ? (
          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-body-sm">
            <div>
              <dt className="lr-label">Office</dt>
              <dd className="mt-0.5 font-semibold">President of the Republic</dd>
            </div>
            <div>
              <dt className="lr-label">Term</dt>
              <dd className="mt-0.5 font-semibold">Five years</dd>
            </div>
            <div>
              <dt className="lr-label">Ballot</dt>
              <dd className="mt-0.5 font-semibold">National ranked-choice</dd>
            </div>
          </dl>
        ) : null}
      </div>
      {election.myCharId && !localIsEnded && (
        <div className="shrink-0">
          {canEnter && (
            <button
              onClick={onEnter}
              disabled={actionLoading}
              className={
                isTerenaPresidential
                  ? "lr-btn lr-btn-primary"
                  : "rounded-lg bg-primary px-5 py-2.5 text-body font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:bg-card-border disabled:text-muted disabled:hover:bg-card-border"
              }
            >
              {actionLoading ? "…" : "Enter race"}
            </button>
          )}
          {canWithdraw && (
            <button
              onClick={onWithdraw}
              disabled={actionLoading}
              className={
                isTerenaPresidential
                  ? "lr-btn lr-btn-sm"
                  : "rounded-lg border border-error/50 bg-error/10 px-5 py-2.5 text-body font-semibold text-error transition-colors hover:bg-error/20 disabled:opacity-50"
              }
            >
              {actionLoading ? "…" : "Withdraw"}
            </button>
          )}
        </div>
      )}
    </header>
  );
}
