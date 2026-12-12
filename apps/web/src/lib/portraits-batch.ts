import { and, eq, inArray } from "@lorsain/db/drizzle";
import { politicians, portraitVariants } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";

function portraitAssetUrl(portraitKey: string, variant: string): string {
  const parts = portraitKey.split("/");
  const politicianId = parts[1];
  const hash = parts[2];
  return `/api/portraits/asset/${politicianId}/${hash}/${variant}.webp`;
}

/** Map of politicianId → approved public portrait URL (or missing). */
export async function getApprovedPortraitUrls(
  politicianIds: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(politicianIds.filter(Boolean))];
  if (!ids.length) return out;
  const db = getDb();
  const rows = await db
    .select({
      id: politicians.id,
      portraitKey: politicians.portraitKey,
    })
    .from(politicians)
    .where(inArray(politicians.id, ids));
  const withKeys = rows.filter((r) => r.portraitKey);
  if (!withKeys.length) return out;

  const approved = await db
    .select({ politicianId: portraitVariants.politicianId })
    .from(portraitVariants)
    .where(
      and(
        inArray(
          portraitVariants.politicianId,
          withKeys.map((r) => r.id),
        ),
        eq(portraitVariants.isActive, true),
        eq(portraitVariants.variant, "200w"),
        eq(portraitVariants.moderationStatus, "approved"),
      ),
    );
  const ok = new Set(approved.map((a) => a.politicianId));
  for (const r of withKeys) {
    if (ok.has(r.id) && r.portraitKey) {
      out.set(r.id, portraitAssetUrl(r.portraitKey, "200w"));
    }
  }
  return out;
}
