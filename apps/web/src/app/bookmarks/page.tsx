"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { GameShell } from "@/components/shell/GameShell";
import {
  listBookmarks,
  removeBookmark,
  type PoliticalBookmark,
} from "@/lib/political-bookmarks";
import { listRecentPolitical, type RecentPoliticalItem } from "@/lib/recent-political";

export default function BookmarksPage() {
  const [bookmarks, setBookmarks] = useState<PoliticalBookmark[]>([]);
  const [recent, setRecent] = useState<RecentPoliticalItem[]>([]);

  function refresh() {
    setBookmarks(listBookmarks());
    setRecent(listRecentPolitical());
  }

  useEffect(() => {
    refresh();
  }, []);

  return (
    <GameShell>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Workspace</p>
          <h1>Bookmarks &amp; recent</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            Personal shortlist stored in this browser. Useful for following politicians, parties,
            and bills without hunting through directories.
          </p>
        </div>
      </div>

      <section className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1.05rem", marginTop: 0 }}>Following</h2>
        {bookmarks.length === 0 ? (
          <p className="lo-muted">
            Nothing saved yet. Use <strong>Follow</strong> on a politician or party dossier.
          </p>
        ) : (
          <ul className="lo-qol-list">
            {bookmarks.map((b) => (
              <li key={`${b.kind}:${b.id}`} style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <Link href={b.href}>{b.label}</Link>
                <span className="lo-muted">
                  {b.kind}
                  {b.meta ? ` · ${b.meta}` : ""}
                </span>
                <button
                  type="button"
                  className="lo-btn lo-btn-ghost lo-btn-compact"
                  onClick={() => {
                    removeBookmark(b.kind, b.id);
                    refresh();
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="lo-card">
        <h2 style={{ fontSize: "1.05rem", marginTop: 0 }}>Recently viewed</h2>
        {recent.length === 0 ? (
          <p className="lo-muted">Open a politician or party page to start a recent list.</p>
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
      </section>
    </GameShell>
  );
}
