import { and, desc, eq } from "drizzle-orm";
import type { Database } from "../index";
import { politicalBookmarks } from "../schema/bookmarks";

export const BOOKMARK_KINDS = ["politician", "party", "bill", "constituency"] as const;
export type BookmarkKind = (typeof BOOKMARK_KINDS)[number];

export type PoliticalBookmarkRow = {
  kind: BookmarkKind;
  id: string;
  label: string;
  href: string;
  meta: string | null;
  savedAt: string;
};

const MAX_BOOKMARKS = 80;

export function isBookmarkKind(value: string): value is BookmarkKind {
  return (BOOKMARK_KINDS as readonly string[]).includes(value);
}

export async function listPoliticalBookmarks(
  db: Database,
  accountId: string,
): Promise<PoliticalBookmarkRow[]> {
  const rows = await db
    .select()
    .from(politicalBookmarks)
    .where(eq(politicalBookmarks.accountId, accountId))
    .orderBy(desc(politicalBookmarks.savedAt))
    .limit(MAX_BOOKMARKS);

  return rows.map((r) => ({
    kind: r.kind as BookmarkKind,
    id: r.entityId,
    label: r.label,
    href: r.href,
    meta: r.meta ?? null,
    savedAt: r.savedAt.toISOString(),
  }));
}

export async function isPoliticalBookmarked(
  db: Database,
  accountId: string,
  kind: BookmarkKind,
  entityId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: politicalBookmarks.id })
    .from(politicalBookmarks)
    .where(
      and(
        eq(politicalBookmarks.accountId, accountId),
        eq(politicalBookmarks.kind, kind),
        eq(politicalBookmarks.entityId, entityId),
      ),
    )
    .limit(1);
  return Boolean(rows[0]);
}

export async function togglePoliticalBookmark(
  db: Database,
  accountId: string,
  entry: {
    kind: BookmarkKind;
    id: string;
    label: string;
    href: string;
    meta?: string | null;
  },
): Promise<{ bookmarked: boolean }> {
  const existing = await db
    .select({ id: politicalBookmarks.id })
    .from(politicalBookmarks)
    .where(
      and(
        eq(politicalBookmarks.accountId, accountId),
        eq(politicalBookmarks.kind, entry.kind),
        eq(politicalBookmarks.entityId, entry.id),
      ),
    )
    .limit(1);

  if (existing[0]) {
    await db.delete(politicalBookmarks).where(eq(politicalBookmarks.id, existing[0].id));
    return { bookmarked: false };
  }

  await db.insert(politicalBookmarks).values({
    accountId,
    kind: entry.kind,
    entityId: entry.id,
    label: entry.label.slice(0, 200),
    href: entry.href.slice(0, 500),
    meta: entry.meta ? entry.meta.slice(0, 200) : null,
  });

  // Cap per-account list by dropping oldest beyond MAX.
  const all = await db
    .select({ id: politicalBookmarks.id })
    .from(politicalBookmarks)
    .where(eq(politicalBookmarks.accountId, accountId))
    .orderBy(desc(politicalBookmarks.savedAt));
  if (all.length > MAX_BOOKMARKS) {
    const drop = all.slice(MAX_BOOKMARKS);
    for (const row of drop) {
      await db.delete(politicalBookmarks).where(eq(politicalBookmarks.id, row.id));
    }
  }

  return { bookmarked: true };
}

export async function removePoliticalBookmark(
  db: Database,
  accountId: string,
  kind: BookmarkKind,
  entityId: string,
): Promise<void> {
  await db
    .delete(politicalBookmarks)
    .where(
      and(
        eq(politicalBookmarks.accountId, accountId),
        eq(politicalBookmarks.kind, kind),
        eq(politicalBookmarks.entityId, entityId),
      ),
    );
}
