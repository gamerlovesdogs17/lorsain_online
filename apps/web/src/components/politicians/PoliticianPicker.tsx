"use client";

import { useEffect, useState } from "react";

export type PickedPolitician = {
  id: string;
  fullName: string;
  slug: string;
  partyShort?: string | null;
};

type Result = {
  id: string;
  fullName: string;
  slug: string;
  party: { short: string | null; name: string } | null;
  control: string;
};

type Props = {
  selected: PickedPolitician[];
  onChange: (next: PickedPolitician[]) => void;
  excludeIds?: string[];
  max?: number;
};

export function PoliticianPicker({ selected, onChange, excludeIds = [], max = 20 }: Props) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const handle = setTimeout(async () => {
      setPending(true);
      const params = new URLSearchParams({ q, pageSize: "15", control: "all" });
      const res = await fetch(`/api/politicians/search?${params}`);
      const data = await res.json().catch(() => ({ results: [] }));
      setResults(data.results ?? []);
      setPending(false);
    }, 200);
    return () => clearTimeout(handle);
  }, [q]);

  function add(r: Result) {
    if (selected.some((s) => s.id === r.id)) return;
    if (excludeIds.includes(r.id)) return;
    if (selected.length >= max) return;
    onChange([
      ...selected,
      { id: r.id, fullName: r.fullName, slug: r.slug, partyShort: r.party?.short ?? null },
    ]);
  }

  function remove(id: string) {
    onChange(selected.filter((s) => s.id !== id));
  }

  return (
    <div>
      <label className="lo-field">
        <span>Search politicians</span>
        <input
          className="lo-input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search by name"
          autoComplete="off"
        />
      </label>
      {selected.length ? (
        <ul style={{ listStyle: "none", padding: 0, margin: "8px 0" }}>
          {selected.map((s) => (
            <li key={s.id} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
              <span style={{ flex: 1 }}>
                {s.fullName}
                {s.partyShort ? ` (${s.partyShort})` : ""}
              </span>
              <button type="button" className="lo-btn lo-btn-ghost lo-btn-compact" onClick={() => remove(s.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div style={{ maxHeight: 180, overflow: "auto", borderTop: "1px solid var(--color-border, #ddd)" }}>
        {pending ? <p style={{ fontSize: "0.85rem" }}>Searching…</p> : null}
        {results
          .filter((r) => !selected.some((s) => s.id === r.id) && !excludeIds.includes(r.id))
          .map((r) => (
            <button
              key={r.id}
              type="button"
              className="lo-btn lo-btn-ghost"
              style={{ display: "block", width: "100%", textAlign: "left", marginBottom: 4 }}
              onClick={() => add(r)}
            >
              {r.fullName}
              {r.party?.short ? ` · ${r.party.short}` : ""}
              {r.control === "human" ? " · player" : ""}
            </button>
          ))}
      </div>
    </div>
  );
}
