"use client";

import { useEffect, useState } from "react";
import {
  isBookmarked,
  toggleBookmark,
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

  useEffect(() => {
    setOn(isBookmarked(kind, id));
  }, [kind, id]);

  return (
    <button
      type="button"
      className={on ? "lo-btn lo-btn-compact" : "lo-btn lo-btn-ghost lo-btn-compact"}
      aria-pressed={on}
      title={on ? "Remove bookmark" : "Bookmark for later"}
      onClick={() => {
        const next = toggleBookmark({ kind, id, label, href, meta });
        setOn(next);
      }}
    >
      {compact ? (on ? "Bookmarked" : "Bookmark") : on ? "Following" : "Follow"}
    </button>
  );
}
