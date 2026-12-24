"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Skeleton, TabRowSkeleton } from "@/components/ui";
import {
  PoliticalOperationsTabs,
  type PoliticalOperationsTab,
} from "./components/PoliticalOperationsTabs";
import { PresidentialElectionPanel } from "./components/PresidentialElectionPanel";

interface PageData {
  character: { _id: string; name: string; countryId: string; homeState: string };
  hasUsStateOrganization: boolean;
  activePresidentialCandidacy: {
    electionId: string;
    candidateId: string;
    campaignId: string;
  } | null;
  activeCampaigns: Array<{
    electionId: string;
    candidateId: string;
    electionType: string;
    seatId: string | null;
    label: string;
    raceHref: string;
  }>;
}

export default function PoliticalOperationsPage() {
  const [activeTab, setActiveTab] = useState<PoliticalOperationsTab>("overview");
  const [data, setData] = useState<PageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => {
    fetch("/api/political-operations/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) setForbidden(true);
        else setData(d);
        setLoading(false);
      })
      .catch(() => {
        setForbidden(true);
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl p-6">
        <div className="mb-4 space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-40" />
        </div>
        <TabRowSkeleton count={2} />
        <div className="mt-6 space-y-3 min-h-[160px]">
          <Skeleton className="h-4 w-full max-w-xl" />
          <Skeleton className="h-4 w-3/4 max-w-md" />
        </div>
      </div>
    );
  }
  if (forbidden || !data) {
    return (
      <div className="mx-auto max-w-6xl p-6">
        <h1 className="text-heading font-semibold">Political operations</h1>
        <p className="mt-4 text-muted">
          Sign in with a character to see your campaigns and political operations.{" "}
          <Link href="/login" className="text-primary underline underline-offset-2">
            Sign in
          </Link>
        </p>
      </div>
    );
  }

  const hasUSPresidentialTools = data.hasUsStateOrganization && data.activePresidentialCandidacy;
  const activeCampaigns = data.activeCampaigns ?? [];

  return (
    <div className="mx-auto max-w-6xl p-6">
      <header className="mb-4">
        <h1 className="text-heading font-semibold">Political operations</h1>
        <p className="text-body text-muted">{data.character.name}</p>
      </header>
      {hasUSPresidentialTools && (
        <PoliticalOperationsTabs activeTab={activeTab} onChange={setActiveTab} />
      )}
      <main className="mt-6">
        {(activeTab === "overview" || !hasUSPresidentialTools) && (
          <div className="space-y-4">
            <p className="text-muted">
              Track your candidacies and open your campaign tools from one place.
            </p>
            {activeCampaigns.length > 0 ? (
              <ul className="space-y-2">
                {activeCampaigns.map((campaign) => (
                  <li
                    key={campaign.electionId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-card-border bg-card px-4 py-3"
                  >
                    <span className="text-body text-foreground">
                      {campaign.label}
                      {campaign.seatId ? ` · ${campaign.seatId}` : ""}
                    </span>
                    <Link
                      href={campaign.raceHref}
                      className="text-body font-medium text-primary hover:underline"
                    >
                      Open race
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body text-muted">
                You are not currently a candidate in an active race.
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-2">
              <Link href="/campaign-manager" className="lr-btn lr-btn-primary lr-btn-sm">
                Open Campaign Manager
              </Link>
              <Link href="/elections" className="lr-btn lr-btn-secondary lr-btn-sm">
                View elections
              </Link>
            </div>
          </div>
        )}
        {activeTab === "presidentialElection" && hasUSPresidentialTools && (
          <PresidentialElectionPanel
            activePresidentialCandidacy={data.activePresidentialCandidacy}
          />
        )}
      </main>
    </div>
  );
}
