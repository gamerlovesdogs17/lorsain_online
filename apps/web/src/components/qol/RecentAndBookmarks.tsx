"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchBookmarks, type PoliticalBookmark } from "@/lib/political-bookmarks";
import { listRecentPolitical, type RecentPoliticalItem } from "@/lib/recent-political";

export function RecentAndBookmarks({ compact = false }: { compact?: boolean }) {
  const [bookmarks, setBookmarks] = useState<PoliticalBookmark[]>([]);
  const [recent, setRecent] = useState<RecentPoliticalItem[]>([]);

  useEffect(() => {
    setRecent(listRecentPolitical().slice(0, compact ? 5 : 8));
    let cancelled = false;
    void fetchBookmarks()
      .then((list) => {
        if (!cancelled) setBookmarks(list.slice(0, compact ? 5 : 8));
      })
      .catch(() => {
        if (!cancelled) setBookmarks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [compact]);

  if (bookmarks.length === 0 && recent.length === 0) {
    return (
      <p className="lo-muted" style={{ margin: 0 }}>
        Follow a party or open dossiers to build a shortlist. Bookmarks stay with your account.
      </p>
    );
  }

  return (
    <div className="lo-qol-recent-follow">
      <div>
        <h3 style={{ fontSize: "0.95rem", marginTop: 0 }}>Following</h3>
        {bookmarks.length === 0 ? (
          <p className="lo-muted">Nothing followed yet.</p>
        ) : (
          <ul className="lo-qol-list">
            {bookmarks.map((b) => (
              <li key={`${b.kind}:${b.id}`}>
                <Link href={b.href}>{b.label}</Link>
                {b.meta ? <span className="lo-muted"> · {b.meta}</span> : null}
              </li>
            ))}
          </ul>
        )}
        <p style={{ marginTop: 8 }}>
          <Link href="/bookmarks">Manage bookmarks</Link>
        </p>
      </div>
      <div>
        <h3 style={{ fontSize: "0.95rem", marginTop: 0 }}>Recent</h3>
        {recent.length === 0 ? (
          <p className="lo-muted">No recent visits in this browser session.</p>
        ) : (
          <ul className="lo-qol-list">
            {recent.map((r) => (
              <li key={`${r.kind}:${r.id}`}>
                <Link href={r.href}>{r.label}</Link>
                <span className="lo-muted"> · {r.kind}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
