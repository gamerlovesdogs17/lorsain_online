"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { POLITICS_NAV, SectionNav } from "@/components/lorsain/SectionNav";
import { formatLorsainCompact, formatLorsainNumber } from "@/lib/currency/lorsainCurrency";

type Tab = "organizations" | "opinion" | "events" | "media";

interface OrganizationRow {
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
  issues: string[];
  priorities: Array<{ issueId: string; salience: number; direction: number }>;
  status: string;
  leadership: { kind: string; name: string; title: string };
  treasury: number;
  capacity: number;
  baseConstituents: number;
  explicitMemberCount: number;
  linkedSectorTypes: string[];
  nativeUnionCount: number;
  mediaProfile: {
    ownership: string;
    editorialStance: number;
    audienceSize: number;
    credibility: number;
    licenseStatus: string;
    reportsPerTurn: number;
    editorialCapacity: number;
    reach: string[];
  } | null;
  restriction: { reason: string; imposedTurn: number; caseFiled: boolean } | null;
  viewerMembership: { role: string; isLeader: boolean; participationScore: number } | null;
  nativeUnions: Array<{
    id: string;
    name: string;
    sectorType: string;
    approval: number;
    suspended: boolean;
    hasPlayerLeader: boolean;
  }>;
}

interface OpinionView {
  turn: number;
  national: {
    governmentApproval: number;
    institutionalTrust: Record<string, number>;
    issueSalience: Record<string, number>;
    confidence: number;
  };
  regions: Array<{
    regionId: string;
    regionName: string;
    governmentApproval: number;
    institutionalTrust: Record<string, number>;
    confidence: number;
    topIssues: Array<{ issueId: string; name: string; salience: number }>;
    drivers: Array<{ id: string; label: string; effect: number; detail: string }>;
  }>;
  groups: Array<{
    groupId: string;
    name: string;
    weight: number;
    governmentApproval: number;
    institutionalTrust: Record<string, number>;
    topIssues: string[];
  }>;
  drivers: Array<{ id: string; label: string; effect: number; detail: string }>;
  mediaCoverage: {
    reports: number;
    editorials: number;
    outlets: number;
    pressFreedomNote: string;
  };
  civilSocietyActivity: { advocacy: number; activeEvents: number; participants: number };
  uncertainty: number;
  prevDelta: { governmentApproval: number };
}

interface EventView {
  id: string;
  orgId: string;
  orgSlug: string | null;
  orgName: string;
  kind: string;
  title: string;
  description: string;
  issueId?: string;
  regionIds: string[];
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
}

interface MediaView {
  id: string;
  title: string;
  content: string;
  newsKind: "report" | "editorial";
  authorName: string;
  organizationSlug: string | null;
  organizationName: string | null;
  ownership: string | null;
  editorialStance: number | null;
  credibility: number | null;
  regions: string[];
  turn: number | null;
  createdAt: string;
}

interface DirectoryResponse {
  seeded: boolean;
  currentTurn: number;
  currentYear: number;
  constitution: {
    civilLiberties: string;
    pressFreedom: string;
    civilSocietyNote: string;
    pressNote: string;
    protestPermitRequired: boolean;
    editorialLicenseRequired: boolean;
  } | null;
  categories: Array<{ id: string; label: string }>;
  regions: Array<{ id: string; name: string }>;
  organizations: OrganizationRow[];
  events: EventView[];
  media: MediaView[];
  opinion: OpinionView | null;
  viewer: { characterId: string; name: string; actions: number } | null;
}

const EVENT_KIND_LABELS: Record<string, string> = {
  petition: "Petition",
  campaign: "Public campaign",
  protest: "Protest",
  demonstration: "Demonstration",
  meeting: "Public meeting",
};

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

function trustEntries(trust: Record<string, number> | undefined) {
  const order = ["courts", "assembly", "executive", "media", "unions", "civilSociety"];
  return order.map((key) => ({
    key,
    label: key === "civilSociety" ? "Civil society" : modeLabel(key),
    value: trust?.[key] ?? 50,
  }));
}

export function CivilSocietyClient() {
  const [tab, setTab] = useState<Tab>("organizations");
  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [mineOnly, setMineOnly] = useState(false);
  const [showFound, setShowFound] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/civil-society", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error ?? "Civil society records could not be loaded.");
      setData(body as DirectoryResponse);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : "Civil society records could not be loaded."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const requested = new URLSearchParams(window.location.search).get("tab");
    if (
      requested === "organizations" ||
      requested === "opinion" ||
      requested === "events" ||
      requested === "media"
    ) {
      setTab(requested);
    }
  }, []);

  const organizations = data?.organizations ?? [];
  const events = data?.events ?? [];
  const media = data?.media ?? [];

  const issueOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const org of organizations) {
      org.priorities.forEach((priority, index) => {
        const label = org.issues[index] ?? priority.issueId;
        if (!map.has(priority.issueId)) map.set(priority.issueId, label);
      });
    }
    if (data?.opinion) {
      for (const row of data.opinion.regions) {
        for (const issue of row.topIssues) {
          if (!map.has(issue.issueId)) map.set(issue.issueId, issue.name);
        }
      }
    }
    return [...map.entries()].map(([id, label]) => ({ id, label }));
  }, [organizations, data?.opinion]);

  const regionOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const region of data?.regions ?? []) map.set(region.id, region.name);
    for (const row of data?.opinion?.regions ?? []) {
      if (!map.has(row.regionId)) map.set(row.regionId, row.regionName);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [data?.regions, data?.opinion]);

  const filteredOrganizations = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return organizations.filter((org) => {
      if (categoryFilter !== "all" && org.category !== categoryFilter) return false;
      if (mineOnly && !org.viewerMembership) return false;
      if (!needle) return true;
      return (
        org.name.toLowerCase().includes(needle) ||
        org.description.toLowerCase().includes(needle) ||
        org.issues.some((issue) => issue.toLowerCase().includes(needle)) ||
        org.constituencyLabel.toLowerCase().includes(needle)
      );
    });
  }, [organizations, categoryFilter, mineOnly, query]);

  async function rsvp(event: EventView) {
    if (!event.orgSlug) return;
    setBusyId(event.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/civil-society/${event.orgSlug}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rsvp_event", eventId: event.id }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error ?? "Could not record participation.");
      setNotice({ kind: "ok", text: `Participation recorded for "${event.title}".` });
      await load();
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Could not record participation.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <SectionNav items={POLITICS_NAV} label="Politics sections" />
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">Politics · Civil society and public life</p>
              <h1 className="lr-title mt-1">Civil society</h1>
              <p className="lr-lede mt-2">
                Unions, employer associations, professional bodies, advocacy organizations, media
                desks and the public they answer to. Organizations act on their own priorities,
                resources and relationships.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/unions" className="lr-btn lr-btn-sm">
                Native unions
              </Link>
              <Link href="/chronicle" className="lr-btn lr-btn-sm">
                The Chronicle
              </Link>
              <Link href="/constitution" className="lr-btn lr-btn-sm">
                Constitutional rights
              </Link>
            </div>
          </div>
        </header>

        <div className="lr-tabs mb-5" role="tablist" aria-label="Civil society sections">
          {(
            [
              ["organizations", "Organizations"],
              ["opinion", "Public opinion"],
              ["events", "Civic events"],
              ["media", "Media desks"],
            ] as Array<[Tab, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              className="lr-tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>

        {notice ? (
          <div className={`lr-alert ${notice.kind === "ok" ? "" : "lr-alert-error"} mb-4`}>
            {notice.text}
          </div>
        ) : null}

        {loading && !data ? (
          <div className="lr-card lr-card-pad space-y-3" aria-busy="true">
            <div className="lr-skeleton h-5 w-1/3" />
            <div className="lr-skeleton h-4 w-full" />
            <div className="lr-skeleton h-4 w-5/6" />
          </div>
        ) : null}

        {loadError ? (
          <div className="lr-alert lr-alert-error">
            {loadError}{" "}
            <button type="button" className="lr-link font-semibold" onClick={() => void load()}>
              Try again
            </button>
          </div>
        ) : null}

        {data && !data.seeded ? (
          <div className="lr-card lr-card-pad">
            <h2 className="lr-section-title">The civil society registry is not active yet</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
              Canonical Terena organizations, media desks and public opinion snapshots are recorded
              when the world clock processes its next turn. This browser does not change a paused
              world.
            </p>
            <Link href="/unions" className="lr-btn lr-btn-primary lr-btn-sm mt-4">
              Go to native unions
            </Link>
          </div>
        ) : null}

        {data?.seeded && tab === "organizations" ? (
          <section role="tabpanel" aria-label="Organizations" className="space-y-5">
            {data.constitution ? (
              <div className="lr-card lr-card-pad">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="lr-section-title">Operative rights for civic life</h2>
                    <p className="lr-meta mt-1">
                      {modeLabel(data.constitution.civilLiberties)} ·{" "}
                      {modeLabel(data.constitution.pressFreedom)}
                    </p>
                  </div>
                  <Link href="/constitution" className="lr-btn lr-btn-sm">
                    Open the Constitution
                  </Link>
                </div>
                <div className="mt-3 grid gap-3 text-sm leading-relaxed text-[var(--lr-muted)] md:grid-cols-2">
                  <p>{data.constitution.civilSocietyNote}</p>
                  <p>{data.constitution.pressNote}</p>
                </div>
              </div>
            ) : null}

            <div className="lr-card lr-card-pad">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="lr-section-title">Organization directory</h2>
                  <p className="lr-meta mt-1">
                    {organizations.length} organizations · {data.currentTurn} turns processed
                  </p>
                </div>
                {data.viewer ? (
                  <button
                    type="button"
                    className="lr-btn lr-btn-primary lr-btn-sm"
                    onClick={() => setShowFound((value) => !value)}
                  >
                    {showFound ? "Close founding form" : "Found an organization"}
                  </button>
                ) : (
                  <Link href="/login" className="lr-btn lr-btn-sm">
                    Sign in to join or found
                  </Link>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-end gap-3">
                <label className="min-w-[190px] flex-1 text-xs text-[var(--lr-muted)]">
                  Search
                  <input
                    className="lr-input mt-1 w-full"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Name, issue or constituency"
                  />
                </label>
                <label className="min-w-[190px] text-xs text-[var(--lr-muted)]">
                  Category
                  <select
                    className="lr-select mt-1 w-full"
                    value={categoryFilter}
                    onChange={(event) => setCategoryFilter(event.target.value)}
                  >
                    <option value="all">All categories</option>
                    {data.categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.label}
                      </option>
                    ))}
                  </select>
                </label>
                {data.viewer ? (
                  <label className="flex items-center gap-2 pb-2 text-sm">
                    <input
                      type="checkbox"
                      checked={mineOnly}
                      onChange={(event) => setMineOnly(event.target.checked)}
                    />
                    My organizations only
                  </label>
                ) : null}
              </div>

              {showFound && data.viewer ? (
                <FoundOrganizationForm
                  categories={data.categories.filter((category) => category.id !== "union")}
                  issueOptions={issueOptions}
                  regionOptions={regionOptions}
                />
              ) : null}

              <div className="lr-grid lr-grid-2 mt-5">
                {filteredOrganizations.map((org) => (
                  <article key={org.id} className="lr-card lr-card-pad">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="lr-label">{org.categoryLabel}</p>
                        <h3 className="mt-1 text-[1.2rem] font-semibold leading-tight">
                          <Link
                            href={`/civil-society/${org.slug}`}
                            className="hover:text-[var(--lr-accent-ink)]"
                          >
                            {org.name}
                          </Link>
                        </h3>
                        <p className="mt-1 text-xs text-[var(--lr-muted)]">
                          {org.constituencyLabel}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {org.status === "suspended" ? (
                          <span className="lr-status lr-status-warning">Restricted</span>
                        ) : null}
                        {org.viewerMembership ? (
                          <span className="lr-status lr-status-accent">
                            {org.viewerMembership.isLeader ? "Leader" : "Member"}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-[var(--lr-muted)]">
                      {org.description}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {org.issues.slice(0, 4).map((issue) => (
                        <span key={issue} className="lr-status">
                          {issue}
                        </span>
                      ))}
                    </div>
                    <dl className="mt-4 border-t border-[var(--lr-divider)] pt-2 text-sm">
                      <div className="lr-kv">
                        <dt>Leadership</dt>
                        <dd className="max-w-[60%] truncate">
                          {org.leadership.name} ({org.leadership.title})
                        </dd>
                      </div>
                      <div className="lr-kv">
                        <dt>Treasury</dt>
                        <dd>{formatLorsainCompact(org.treasury)}</dd>
                      </div>
                      <div className="lr-kv">
                        <dt>Organizing capacity</dt>
                        <dd>{formatLorsainNumber(org.capacity)} / 100</dd>
                      </div>
                      <div className="lr-kv">
                        <dt>Constituency</dt>
                        <dd>
                          {formatLorsainNumber(org.baseConstituents + org.explicitMemberCount)}{" "}
                          people
                        </dd>
                      </div>
                      {org.mediaProfile ? (
                        <div className="lr-kv">
                          <dt>Readers</dt>
                          <dd>{formatLorsainNumber(org.mediaProfile.audienceSize)}</dd>
                        </div>
                      ) : null}
                    </dl>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Link
                        href={`/civil-society/${org.slug}`}
                        className="lr-btn lr-btn-primary lr-btn-sm"
                      >
                        Open profile
                      </Link>
                      {org.nativeUnionCount > 0 ? (
                        <Link href="/unions" className="lr-btn lr-btn-ghost lr-btn-sm">
                          {org.nativeUnionCount} native union{org.nativeUnionCount === 1 ? "" : "s"}
                        </Link>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
              {filteredOrganizations.length === 0 ? (
                <div className="lr-empty mt-4">
                  No organizations match these filters. Clear the search or choose another category.
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {data?.seeded && tab === "opinion" ? (
          <section role="tabpanel" aria-label="Public opinion" className="space-y-5">
            {!data.opinion ? (
              <div className="lr-card lr-card-pad">
                <h2 className="lr-section-title">
                  No public opinion snapshot has been recorded yet
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                  The first national, regional and group snapshot is stored at the end of a
                  processed turn. Approval, institutional trust and issue salience then update
                  gradually from observed conditions.
                </p>
              </div>
            ) : (
              <>
                <div className="lr-card lr-card-pad">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h2 className="lr-section-title">
                        National sentiment, turn {data.opinion.turn}
                      </h2>
                      <p className="lr-meta mt-1">
                        Uncertainty {formatLorsainNumber(data.opinion.uncertainty, 1)} · Confidence
                        in the reading {formatLorsainNumber(data.opinion.national.confidence, 1)} /
                        100
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 text-sm">
                      <span className="lr-status">
                        {data.opinion.mediaCoverage.reports} reports
                      </span>
                      <span className="lr-status">
                        {data.opinion.mediaCoverage.editorials} editorials
                      </span>
                      <span className="lr-status">
                        {data.opinion.civilSocietyActivity.advocacy} advocacy records
                      </span>
                      <span className="lr-status">
                        {data.opinion.civilSocietyActivity.activeEvents} civic events
                      </span>
                    </div>
                  </div>

                  <div className="mt-5 grid gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
                    <div className="rounded border border-[var(--lr-divider)] p-4">
                      <p className="lr-label">Government approval signal</p>
                      <p className="mt-1 text-[2.3rem] font-bold leading-none tabular-nums">
                        {formatLorsainNumber(data.opinion.national.governmentApproval, 1)}
                      </p>
                      <p className="mt-2 text-xs text-[var(--lr-muted)]">
                        Change from previous snapshot:{" "}
                        {data.opinion.prevDelta.governmentApproval >= 0 ? "+" : ""}
                        {formatLorsainNumber(data.opinion.prevDelta.governmentApproval, 2)}
                      </p>
                      <p className="mt-1 text-xs text-[var(--lr-muted)]">
                        This signal feeds the native government approval snapshot with capped
                        modifiers. It does not replace approval.
                      </p>
                    </div>
                    <div>
                      <p className="lr-label">Institutional trust</p>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {trustEntries(data.opinion.national.institutionalTrust).map((row) => (
                          <div key={row.key}>
                            <div className="flex items-center justify-between text-xs">
                              <span>{row.label}</span>
                              <span className="tabular-nums">
                                {formatLorsainNumber(row.value, 1)}
                              </span>
                            </div>
                            <div className="lr-bar-track mt-1">
                              <div
                                className="lr-bar-fill"
                                style={{ width: `${Math.max(2, Math.min(100, row.value))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {data.opinion.drivers.length > 0 ? (
                    <div className="mt-5 border-t border-[var(--lr-divider)] pt-4">
                      <p className="lr-label">What moved sentiment this turn</p>
                      <div className="mt-2 grid gap-2 md:grid-cols-2">
                        {data.opinion.drivers.map((driver) => (
                          <div key={driver.id} className="text-sm">
                            <p className="font-medium">
                              {driver.label}{" "}
                              <span className="tabular-nums text-[var(--lr-muted)]">
                                ({driver.effect >= 0 ? "+" : ""}
                                {formatLorsainNumber(driver.effect, 2)})
                              </span>
                            </p>
                            <p className="text-xs leading-relaxed text-[var(--lr-muted)]">
                              {driver.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="lr-card lr-card-pad">
                  <h2 className="lr-section-title">Regional sentiment</h2>
                  <p className="lr-meta mt-1">
                    Regional macro conditions, local civic activity and media reach. Values are
                    bounded steps, not sudden jumps.
                  </p>
                  <div className="lr-table-wrap mt-3">
                    <table className="lr-table">
                      <thead>
                        <tr>
                          <th>Region</th>
                          <th>Approval</th>
                          <th>Courts</th>
                          <th>Assembly</th>
                          <th>Confidence</th>
                          <th>Leading issues</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.opinion.regions.map((region) => (
                          <tr key={region.regionId}>
                            <td className="font-medium">{region.regionName}</td>
                            <td className="tabular-nums">
                              {formatLorsainNumber(region.governmentApproval, 1)}
                            </td>
                            <td className="tabular-nums">
                              {formatLorsainNumber(region.institutionalTrust.courts, 1)}
                            </td>
                            <td className="tabular-nums">
                              {formatLorsainNumber(region.institutionalTrust.assembly, 1)}
                            </td>
                            <td className="tabular-nums">
                              {formatLorsainNumber(region.confidence, 1)}
                            </td>
                            <td>
                              {region.topIssues.map((issue) => issue.name).join(", ") ||
                                "No clear issue"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="lr-card lr-card-pad">
                  <h2 className="lr-section-title">Population groups</h2>
                  <p className="lr-meta mt-1">
                    Groups weigh household or business conditions and their own priorities
                    differently.
                  </p>
                  <div className="lr-grid lr-grid-2 mt-3">
                    {data.opinion.groups.map((group) => (
                      <article
                        key={group.groupId}
                        className="border-t border-[var(--lr-divider)] pt-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="text-base font-semibold">{group.name}</h3>
                            <p className="text-xs text-[var(--lr-muted)]">
                              Weight {formatLorsainNumber(group.weight * 100, 1)}% of the public
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-lg font-bold tabular-nums">
                              {formatLorsainNumber(group.governmentApproval, 1)}
                            </p>
                            <p className="text-xs text-[var(--lr-muted)]">Approval</p>
                          </div>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-[var(--lr-muted)]">
                          Top priorities: {group.topIssues.join(", ")}. Trust in unions{" "}
                          {formatLorsainNumber(group.institutionalTrust.unions, 1)}, courts{" "}
                          {formatLorsainNumber(group.institutionalTrust.courts, 1)}, media{" "}
                          {formatLorsainNumber(group.institutionalTrust.media, 1)}.
                        </p>
                      </article>
                    ))}
                  </div>
                </div>
              </>
            )}
          </section>
        ) : null}

        {data?.seeded && tab === "events" ? (
          <section role="tabpanel" aria-label="Civic events" className="space-y-4">
            <div className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Civic events and mobilization</h2>
              <p className="mt-1 text-sm leading-relaxed text-[var(--lr-muted)]">
                Every entry below is a persisted organizational event with a sponsor, planned
                participation, permit status and, once finished, a recorded outcome. Nothing is
                listed here unless the event exists in the world record.
              </p>
            </div>
            {events.length === 0 ? (
              <div className="lr-empty">No civic events have been organized in Terena yet.</div>
            ) : (
              <div className="space-y-3">
                {events.map((event) => (
                  <article key={event.id} className="lr-card lr-card-pad">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="lr-label">
                          {EVENT_KIND_LABELS[event.kind] ?? event.kind} ·{" "}
                          {event.orgSlug ? (
                            <Link href={`/civil-society/${event.orgSlug}`} className="lr-link">
                              {event.orgName}
                            </Link>
                          ) : (
                            event.orgName
                          )}
                        </p>
                        <h3 className="mt-1 text-lg font-semibold leading-snug">{event.title}</h3>
                      </div>
                      <span className="lr-status shrink-0">
                        {EVENT_STATUS_LABELS[event.status] ?? event.status}
                      </span>
                    </div>
                    {event.description ? (
                      <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                        {event.description}
                      </p>
                    ) : null}
                    <dl className="mt-3 grid gap-x-5 gap-y-1 text-sm sm:grid-cols-2">
                      <div className="lr-kv">
                        <dt>Regions</dt>
                        <dd>{event.regionNames.join(", ") || "Nationwide"}</dd>
                      </div>
                      <div className="lr-kv">
                        <dt>Schedule</dt>
                        <dd>
                          {event.status === "planned"
                            ? `Starts turn ${event.startTurn}, lasts ${event.durationTurns} turn${event.durationTurns === 1 ? "" : "s"}`
                            : `Turn ${event.startTurn} to ${event.endTurn}`}
                        </dd>
                      </div>
                      <div className="lr-kv">
                        <dt>Participation</dt>
                        <dd>
                          {formatLorsainNumber(event.actualParticipants)} recorded of{" "}
                          {formatLorsainNumber(event.plannedParticipants)} planned
                        </dd>
                      </div>
                      <div className="lr-kv">
                        <dt>Permit</dt>
                        <dd>{PERMIT_LABELS[event.permitStatus] ?? event.permitStatus}</dd>
                      </div>
                      <div className="lr-kv">
                        <dt>Organizing cost</dt>
                        <dd>
                          {formatLorsainNumber(event.capacityCost)} capacity
                          {event.moneyCost > 0
                            ? ` and ${formatLorsainCompact(event.moneyCost)}`
                            : ""}
                        </dd>
                      </div>
                      <div className="lr-kv">
                        <dt>Organized by</dt>
                        <dd>{event.createdByName}</dd>
                      </div>
                    </dl>
                    {event.permitNote ? (
                      <p className="mt-2 text-xs text-[var(--lr-muted)]">{event.permitNote}</p>
                    ) : null}
                    {event.outcomeSummary ? (
                      <p className="mt-2 text-sm leading-relaxed">{event.outcomeSummary}</p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {data.viewer &&
                      (event.status === "active" || event.status === "planned") &&
                      event.orgSlug ? (
                        <button
                          type="button"
                          className="lr-btn lr-btn-primary lr-btn-sm"
                          disabled={busyId === event.id}
                          onClick={() => void rsvp(event)}
                        >
                          {busyId === event.id ? "Recording..." : "Participate (1 action)"}
                        </button>
                      ) : null}
                      {event.orgSlug ? (
                        <Link
                          href={`/civil-society/${event.orgSlug}`}
                          className="lr-btn lr-btn-ghost lr-btn-sm"
                        >
                          Sponsor profile
                        </Link>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {data?.seeded && tab === "media" ? (
          <section role="tabpanel" aria-label="Media desks" className="space-y-5">
            <div className="lr-grid lr-grid-2">
              {organizations
                .filter((org) => org.category === "media")
                .map((outlet) => (
                  <article key={outlet.id} className="lr-card lr-card-pad">
                    <p className="lr-label">Media organization</p>
                    <h2 className="mt-1 text-xl font-semibold">
                      <Link
                        href={`/civil-society/${outlet.slug}`}
                        className="hover:text-[var(--lr-accent-ink)]"
                      >
                        {outlet.name}
                      </Link>
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                      {outlet.description}
                    </p>
                    <dl className="mt-3 text-sm">
                      <div className="lr-kv">
                        <dt>Ownership</dt>
                        <dd className="max-w-[60%] text-right">{outlet.mediaProfile?.ownership}</dd>
                      </div>
                      <div className="lr-kv">
                        <dt>Audience</dt>
                        <dd>{formatLorsainNumber(outlet.mediaProfile?.audienceSize ?? 0)}</dd>
                      </div>
                      <div className="lr-kv">
                        <dt>Credibility</dt>
                        <dd>{formatLorsainNumber(outlet.mediaProfile?.credibility ?? 0)} / 100</dd>
                      </div>
                      <div className="lr-kv">
                        <dt>Reach</dt>
                        <dd className="max-w-[60%] text-right">
                          {outlet.mediaProfile?.reach.slice(0, 4).join(", ")}
                          {(outlet.mediaProfile?.reach.length ?? 0) > 4 ? " and more" : ""}
                        </dd>
                      </div>
                      <div className="lr-kv">
                        <dt>Licence</dt>
                        <dd>{modeLabel(outlet.mediaProfile?.licenseStatus ?? "")}</dd>
                      </div>
                    </dl>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link
                        href={`/civil-society/${outlet.slug}`}
                        className="lr-btn lr-btn-primary lr-btn-sm"
                      >
                        Newsroom profile
                      </Link>
                      {outlet.restriction ? (
                        <span className="lr-status lr-status-warning">Under restriction</span>
                      ) : null}
                    </div>
                  </article>
                ))}
            </div>

            <div className="lr-card lr-card-pad">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="lr-section-title">Reports and editorials</h2>
                  <p className="lr-meta mt-1">
                    Factual reports cite persisted records. Editorials are labeled as the view of
                    the outlet that published them.
                  </p>
                </div>
                <Link href="/chronicle" className="lr-btn lr-btn-sm">
                  Open The Chronicle
                </Link>
              </div>
              {media.length === 0 ? (
                <div className="lr-empty mt-4">
                  Outlets have not filed any reports or editorials yet. The news desk runs when the
                  world clock advances.
                </div>
              ) : (
                <div className="mt-4 divide-y divide-[var(--lr-divider)]">
                  {media.map((post) => (
                    <article key={post.id} className="py-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`lr-status ${post.newsKind === "editorial" ? "lr-status-warning" : "lr-status-accent"}`}
                        >
                          {post.newsKind === "editorial" ? "Editorial" : "Report"}
                        </span>
                        <span className="text-xs font-semibold">
                          {post.organizationSlug ? (
                            <Link
                              href={`/civil-society/${post.organizationSlug}`}
                              className="lr-link"
                            >
                              {post.organizationName ?? post.authorName}
                            </Link>
                          ) : (
                            (post.organizationName ?? post.authorName)
                          )}
                        </span>
                        {post.ownership ? (
                          <span className="text-xs text-[var(--lr-muted)]">{post.ownership}</span>
                        ) : null}
                        {post.turn ? (
                          <span className="text-xs text-[var(--lr-muted)]">Turn {post.turn}</span>
                        ) : null}
                      </div>
                      <h3 className="mt-2 text-lg font-semibold leading-snug">
                        <Link
                          href={`/news/${post.id}`}
                          className="hover:text-[var(--lr-accent-ink)]"
                        >
                          {post.title}
                        </Link>
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                        {post.content}
                      </p>
                      {post.regions.length > 0 ? (
                        <p className="mt-2 text-xs text-[var(--lr-muted)]">
                          Reported for: {post.regions.join(", ")}
                        </p>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function FoundOrganizationForm({
  categories,
  issueOptions,
  regionOptions,
}: {
  categories: Array<{ id: string; label: string }>;
  issueOptions: Array<{ id: string; label: string }>;
  regionOptions: Array<{ id: string; name: string }>;
}) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState(categories[0]?.id ?? "community");
  const [description, setDescription] = useState("");
  const [constituencyLabel, setConstituencyLabel] = useState("");
  const [issueIds, setIssueIds] = useState<string[]>([]);
  const [regionIds, setRegionIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);

  function toggle(list: string[], value: string, setter: (next: string[]) => void, max: number) {
    if (list.includes(value)) setter(list.filter((row) => row !== value));
    else if (list.length < max) setter([...list, value]);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (issueIds.length === 0) {
      setError("Choose at least one policy priority.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/civil-society/found", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          category,
          description,
          constituencyLabel: constituencyLabel || undefined,
          issueIds,
          regionIds: regionIds.length > 0 ? regionIds : undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error ?? "The organization could not be founded.");
      setCreatedSlug(body.slug ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The organization could not be founded.");
    } finally {
      setSubmitting(false);
    }
  }

  if (createdSlug) {
    return (
      <div className="lr-alert mt-4">
        The organization has been founded.{" "}
        <Link href={`/civil-society/${createdSlug}`} className="lr-link font-semibold">
          Open its profile
        </Link>
        .
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mt-4 rounded border border-[var(--lr-divider)] p-4">
      <h3 className="text-base font-semibold">Found a civil society organization</h3>
      <p className="mt-1 text-sm leading-relaxed text-[var(--lr-muted)]">
        Founding requires 5 actions and a founding fee of Ŧ25,000 for civic, community,
        environmental, civil liberties, agricultural, regional, professional, employer or business
        organizations, or Ŧ50,000 for a media outlet. The fee goes to the new organization&apos;s
        treasury. Industry unions are founded through the native union pages.
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <label className="text-xs text-[var(--lr-muted)]">
          Name
          <input
            className="lr-input mt-1 w-full"
            value={name}
            minLength={4}
            maxLength={80}
            required
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="text-xs text-[var(--lr-muted)]">
          Category
          <select
            className="lr-select mt-1 w-full"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {categories.map((row) => (
              <option key={row.id} value={row.id}>
                {row.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--lr-muted)] md:col-span-2">
          Public description
          <textarea
            className="lr-textarea mt-1 min-h-20 w-full"
            value={description}
            maxLength={420}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <label className="text-xs text-[var(--lr-muted)] md:col-span-2">
          Constituency (who the organization speaks for)
          <input
            className="lr-input mt-1 w-full"
            value={constituencyLabel}
            maxLength={120}
            placeholder="Example: Small manufacturers in the northern provinces"
            onChange={(event) => setConstituencyLabel(event.target.value)}
          />
        </label>
      </div>
      <div className="mt-3">
        <p className="lr-label">Policy priorities (1 to 4)</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {issueOptions.map((issue) => (
            <label key={issue.id} className="flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={issueIds.includes(issue.id)}
                onChange={() => toggle(issueIds, issue.id, setIssueIds, 4)}
              />
              {issue.label}
            </label>
          ))}
        </div>
      </div>
      {regionOptions.length > 0 ? (
        <div className="mt-3">
          <p className="lr-label">Regional focus (optional, up to 6)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {regionOptions.map((region) => (
              <label key={region.id} className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={regionIds.includes(region.id)}
                  onChange={() => toggle(regionIds, region.id, setRegionIds, 6)}
                />
                {region.name}
              </label>
            ))}
          </div>
        </div>
      ) : null}
      {error ? <div className="lr-alert lr-alert-error mt-3">{error}</div> : null}
      <button type="submit" className="lr-btn lr-btn-primary lr-btn-sm mt-4" disabled={submitting}>
        {submitting ? "Founding..." : "Found organization (5 actions)"}
      </button>
    </form>
  );
}
