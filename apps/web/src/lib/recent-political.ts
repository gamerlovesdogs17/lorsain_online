export type RecentPoliticalItem = {
  kind: string;
  id: string;
  label: string;
  href: string;
  visitedAt: string;
};

const KEY = "lorsain.recentPolitical.v1";
const MAX = 12;

function readAll(): RecentPoliticalItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentPoliticalItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function listRecentPolitical(): RecentPoliticalItem[] {
  return readAll();
}

export function recordRecentPolitical(entry: Omit<RecentPoliticalItem, "visitedAt">) {
  if (typeof window === "undefined") return;
  const next = readAll().filter((r) => !(r.kind === entry.kind && r.id === entry.id));
  next.unshift({ ...entry, visitedAt: new Date().toISOString() });
  window.localStorage.setItem(KEY, JSON.stringify(next.slice(0, MAX)));
}
