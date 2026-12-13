export type BookmarkKind = "politician" | "party" | "bill" | "constituency";

export type PoliticalBookmark = {
  kind: BookmarkKind;
  id: string;
  label: string;
  href: string;
  meta?: string | null;
  savedAt: string;
};

const KEY = "lorsain.politicalBookmarks.v1";

function readAll(): PoliticalBookmark[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PoliticalBookmark[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(items: PoliticalBookmark[]) {
  window.localStorage.setItem(KEY, JSON.stringify(items.slice(0, 80)));
}

export function listBookmarks(): PoliticalBookmark[] {
  return readAll().sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
}

export function isBookmarked(kind: BookmarkKind, id: string): boolean {
  return readAll().some((b) => b.kind === kind && b.id === id);
}

export function toggleBookmark(entry: Omit<PoliticalBookmark, "savedAt">): boolean {
  const all = readAll();
  const idx = all.findIndex((b) => b.kind === entry.kind && b.id === entry.id);
  if (idx >= 0) {
    all.splice(idx, 1);
    writeAll(all);
    return false;
  }
  all.unshift({ ...entry, savedAt: new Date().toISOString() });
  writeAll(all);
  return true;
}

export function removeBookmark(kind: BookmarkKind, id: string) {
  writeAll(readAll().filter((b) => !(b.kind === kind && b.id === id)));
}
