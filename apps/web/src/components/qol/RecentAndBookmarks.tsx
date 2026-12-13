"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { listBookmarks, type PoliticalBookmark } from "@/lib/political-bookmarks";
import { listRecentPolitical, type RecentPoliticalItem } from "@/lib/recent-political";

export function RecentAndBookmarks({ compact = false }: { compact?: boolean }) {
  const [recent, setRecent] = useState<RecentPoliticalItem[]>([]);
  const [bookmarks, setBookmarks] = useState<PoliticalBookmark[]>([]);

  useEffect(() => {
    setRecent(listRecentPolitical().slice(0, compact ? 5 : 8));
    setBookmarks(listBookmarks().slice(0, compact ? 5 : 8));
  }, [compact]);

  if (recent.length === 0 && bookmarks.length === 0) {
    return (
      <p className="lo-muted" style={{ margin: 0, fontSize: "0.85rem" }}>
        Bookmark politicians or parties from their pages to build a shortlist. Recent visits appear
        here automatically.
      </p>
    );
  }

  return (
    <div className="lo-qol-lists">
      {bookmarks.length > 0 ? (
        <div>
          <h3 className="lo-qol-list-heading">Following</h3>
          <ul className="lo-qol-list">
            {bookmarks.map((b) => (
              <li key={`${b.kind}:${b.id}`}>
                <Link href={b.href}>{b.label}</Link>
                {b.meta ? <span className="lo-muted"> · {b.meta}</span> : null}
              </li>
            ))}
          </ul>
          <p style={{ margin: "6px 0 0", fontSize: "0.8rem" }}>
            <Link href="/bookmarks">Manage bookmarks</Link>
          </p>
        </div>
      ) : null}
      {recent.length > 0 ? (
        <div>
          <h3 className="lo-qol-list-heading">Recent</h3>
          <ul className="lo-qol-list">
            {recent.map((r) => (
              <li key={`${r.kind}:${r.id}`}>
                <Link href={r.href}>{r.label}</Link>
                <span className="lo-muted"> · {r.kind}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
