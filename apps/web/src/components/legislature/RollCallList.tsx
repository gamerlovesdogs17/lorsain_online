"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type Ballot = {
  politicianId: string;
  vote: string;
  fullName: string;
  slug: string;
  followedWhip: boolean | null;
};

export function RollCallList({ ballots }: { ballots: Ballot[] }) {
  const [filter, setFilter] = useState<"all" | "yes" | "no" | "abstain">("all");
  const [page, setPage] = useState(1);
  const pageSize = 40;

  const filtered = useMemo(() => {
    if (filter === "all") return ballots;
    return ballots.filter((b) => b.vote === filter);
  }, [ballots, filter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const slice = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        {(["all", "yes", "no", "abstain"] as const).map((f) => (
          <button
            key={f}
            type="button"
            className="lo-btn lo-btn-ghost lo-btn-compact"
            onClick={() => {
              setFilter(f);
              setPage(1);
            }}
          >
            {f === "all" ? `All (${ballots.length})` : `${f} (${ballots.filter((b) => b.vote === f).length})`}
          </button>
        ))}
      </div>
      <ul className="lo-agenda-list">
        {slice.map((b) => (
          <li key={b.politicianId} className="lo-agenda-item">
            <span className="lo-agenda-kind">{b.vote}</span>
            <Link href={`/politicians/${b.slug}`} className="lo-agenda-title">
              {b.fullName}
            </Link>
            <span className="lo-agenda-detail">
              {b.followedWhip == null ? "" : b.followedWhip ? "followed whip" : "broke whip"}
            </span>
          </li>
        ))}
      </ul>
      <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center" }}>
        <button type="button" className="lo-btn lo-btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
          Previous
        </button>
        <span style={{ fontSize: "0.8rem" }}>
          Page {page} of {pageCount}
        </span>
        <button
          type="button"
          className="lo-btn lo-btn-ghost"
          disabled={page >= pageCount}
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
