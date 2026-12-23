"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatLorsainCompact, formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import { FoundOrganizationForm } from "./FoundOrganizationForm";
import { modeLabel, type DirectoryResponse } from "./types";

export function OrganizationsSection({ initialData }: { initialData: DirectoryResponse }) {
  const [data, setData] = useState(initialData);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [mineOnly, setMineOnly] = useState(false);
  const [showFound, setShowFound] = useState(false);

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/civil-society", { cache: "no-store" });
      if (!res.ok) return;
      const body = await res.json();
      setData(body as DirectoryResponse);
    } catch {
      /* Keep the already rendered directory when a refresh fails. */
    }
  }, []);

  const organizations = data.organizations;

  const issueOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const org of organizations) {
      org.priorities.forEach((priority, index) => {
        const label = org.issues[index] ?? priority.issueId;
        if (!map.has(priority.issueId)) map.set(priority.issueId, label);
      });
    }
    if (data.opinion) {
      for (const row of data.opinion.regions) {
        for (const issue of row.topIssues) {
          if (!map.has(issue.issueId)) map.set(issue.issueId, issue.name);
        }
      }
    }
    return [...map.entries()].map(([id, label]) => ({ id, label }));
  }, [organizations, data.opinion]);

  const regionOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const region of data.regions) map.set(region.id, region.name);
    for (const row of data.opinion?.regions ?? []) {
      if (!map.has(row.regionId)) map.set(row.regionId, row.regionName);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [data.regions, data.opinion]);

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

  return (
    <section aria-label="Organizations" className="space-y-5">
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
            onFounded={() => void reload()}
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
                  <p className="mt-1 text-xs text-[var(--lr-muted)]">{org.constituencyLabel}</p>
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
                    {formatLorsainNumber(org.baseConstituents + org.explicitMemberCount)} people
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
  );
}
