"use client";

import { useEffect, useState } from "react";
import {
  discardLegacyBrowserBookmarks,
  isBookmarkedRemote,
  toggleBookmarkRemote,
  type BookmarkKind,
} from "@/lib/political-bookmarks";

type Props = {
  kind: BookmarkKind;
  id: string;
  label: string;
  href: string;
  meta?: string | null;
  compact?: boolean;
};

export function BookmarkToggle({ kind, id, label, href, meta = null, compact = false }: Props) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    discardLegacyBrowserBookmarks();
    let cancelled = false;
    void isBookmarkedRemote(kind, id)
      .then((v) => {
        if (!cancelled) setOn(v);
      })
      .catch(() => {
        if (!cancelled) setOn(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, id]);

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 4 }}>
      <button
        type="button"
        className={on ? "lo-btn lo-btn-compact" : "lo-btn lo-btn-ghost lo-btn-compact"}
        aria-pressed={on}
        disabled={busy}
        title={on ? "Remove bookmark" : "Bookmark for later"}
        onClick={() => {
          setBusy(true);
          setError(null);
          void toggleBookmarkRemote({ kind, id, label, href, meta })
            .then((next) => setOn(next))
            .catch((err: unknown) => {
              setError(err instanceof Error ? err.message : "Could not update follow");
            })
            .finally(() => setBusy(false));
        }}
      >
        {compact ? (on ? "Bookmarked" : "Bookmark") : on ? "Following" : "Follow"}
      </button>
      {error ? (
        <span className="lo-form-error" role="alert" style={{ fontSize: "0.8rem" }}>
          {error}
        </span>
      ) : null}
    </span>
  );
}
