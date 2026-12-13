"use client";

import { useMemo, useState } from "react";

type SectionMeta = { id: string; title: string };

export function HelpSearch({ sections }: { sections: SectionMeta[] }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return sections;
    return sections.filter((s) => s.title.toLowerCase().includes(needle) || s.id.includes(needle));
  }, [q, sections]);

  return (
    <div className="lo-help-search" style={{ marginBottom: 16 }}>
      <label className="lo-label" htmlFor="help-search">
        Search handbook
      </label>
      <input
        id="help-search"
        className="lo-input"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="e.g. elections, paused, cabinet…"
      />
      <nav className="lo-party-section-nav" aria-label="Help sections" style={{ marginTop: 10 }}>
        {filtered.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="lo-party-section-link">
            {s.title}
          </a>
        ))}
        {filtered.length === 0 ? (
          <span className="lo-muted" style={{ padding: "7px 12px" }}>
            No matching sections
          </span>
        ) : null}
      </nav>
    </div>
  );
}
