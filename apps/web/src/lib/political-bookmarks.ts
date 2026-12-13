/**
 * Account-scoped political bookmarks (server-backed).
 * Legacy browser-local `lorsain.politicalBookmarks.v1` is discarded without migration
 * so orphaned shortlists never attach to the next signed-in account.
 */

export type BookmarkKind = "politician" | "party" | "bill" | "constituency";

export type PoliticalBookmark = {
  kind: BookmarkKind;
  id: string;
  label: string;
  href: string;
  meta?: string | null;
  savedAt: string;
};

const LEGACY_KEY = "lorsain.politicalBookmarks.v1";

/** Drop unscoped browser bookmarks once; never assign them to the current account. */
export function discardLegacyBrowserBookmarks(): void {
  if (typeof window === "undefined") return;
  try {
    if (window.localStorage.getItem(LEGACY_KEY) != null) {
      window.localStorage.removeItem(LEGACY_KEY);
    }
  } catch {
    /* ignore */
  }
}

export async function fetchBookmarks(): Promise<PoliticalBookmark[]> {
  discardLegacyBrowserBookmarks();
  const res = await fetch("/api/bookmarks", { credentials: "same-origin", cache: "no-store" });
  if (res.status === 401) return [];
  if (!res.ok) throw new Error("Could not load bookmarks");
  const data = (await res.json()) as { bookmarks?: PoliticalBookmark[] };
  return Array.isArray(data.bookmarks) ? data.bookmarks : [];
}

export async function isBookmarkedRemote(kind: BookmarkKind, id: string): Promise<boolean> {
  const list = await fetchBookmarks();
  return list.some((b) => b.kind === kind && b.id === id);
}

export async function toggleBookmarkRemote(entry: {
  kind: BookmarkKind;
  id: string;
  label: string;
  href: string;
  meta?: string | null;
}): Promise<boolean> {
  discardLegacyBrowserBookmarks();
  const res = await fetch("/api/bookmarks", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entry),
  });
  if (res.status === 401) throw new Error("Sign in to follow political entities");
  if (!res.ok) throw new Error("Could not update bookmark");
  const data = (await res.json()) as { bookmarked?: boolean };
  return Boolean(data.bookmarked);
}

export async function removeBookmarkRemote(kind: BookmarkKind, id: string): Promise<void> {
  discardLegacyBrowserBookmarks();
  const res = await fetch("/api/bookmarks", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, id, action: "remove" }),
  });
  if (res.status === 401) throw new Error("Sign in required");
  if (!res.ok) throw new Error("Could not remove bookmark");
}

/** @deprecated Use fetchBookmarks — kept name for call-site migration. */
export function listBookmarks(): PoliticalBookmark[] {
  return [];
}

/** @deprecated Use toggleBookmarkRemote. */
export function toggleBookmark(_entry: Omit<PoliticalBookmark, "savedAt">): boolean {
  return false;
}

/** @deprecated Use removeBookmarkRemote. */
export function removeBookmark(_kind: BookmarkKind, _id: string): void {}

/** @deprecated Use isBookmarkedRemote. */
export function isBookmarked(_kind: BookmarkKind, _id: string): boolean {
  return false;
}
