"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/shell/GameShell";
import {
  discardLegacyBrowserBookmarks,
  fetchBookmarks,
  removeBookmarkRemote,
  type PoliticalBookmark,
} from "@/lib/political-bookmarks";
import { listRecentPolitical, type RecentPoliticalItem } from "@/lib/recent-political";

export default function BookmarksPage() {
  const [bookmarks, setBookmarks] = useState<PoliticalBookmark[]>([]);
  const [recent, setRecent] = useState<RecentPoliticalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);

  const refresh = useCallback(async () => {
    discardLegacyBrowserBookmarks();
    setRecent(listRecentPolitical());
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/bookmarks", { credentials: "same-origin", cache: "no-store" });
      if (res.status === 401) {
        setSignedOut(true);
        setBookmarks([]);
        return;
      }
      setSignedOut(false);
      if (!res.ok) throw new Error("Could not load bookmarks");
      const data = (await res.json()) as { bookmarks?: PoliticalBookmark[] };
      setBookmarks(Array.isArray(data.bookmarks) ? data.bookmarks : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load bookmarks");
      setBookmarks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <GameShell>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Workspace</p>
          <h1>Bookmarks &amp; recent</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            Following is stored with your account so it does not leak between players on the same
            browser. Recent visits remain device-local for this session.
          </p>
        </div>
      </div>

      <section className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1.05rem", marginTop: 0 }}>Following</h2>
        {signedOut ? (
          <p className="lo-muted">
            <Link href="/login">Sign in</Link> to follow politicians, parties, and bills.
          </p>
        ) : loading ? (
          <p className="lo-muted">Loading your shortlist…</p>
        ) : error ? (
          <p className="lo-form-error" role="alert">
            {error}
          </p>
        ) : bookmarks.length === 0 ? (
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
                    void removeBookmarkRemote(b.kind, b.id)
                      .then(() => fetchBookmarks())
                      .then(setBookmarks)
                      .catch((err: unknown) =>
                        setError(err instanceof Error ? err.message : "Remove failed"),
                      );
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
