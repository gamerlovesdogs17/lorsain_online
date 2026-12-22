"use client";

import { useState } from "react";
import Link from "next/link";

export function FoundOrganizationForm({
  categories,
  issueOptions,
  regionOptions,
  onFounded,
}: {
  categories: Array<{ id: string; label: string }>;
  issueOptions: Array<{ id: string; label: string }>;
  regionOptions: Array<{ id: string; name: string }>;
  onFounded?: () => void;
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
      onFounded?.();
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
