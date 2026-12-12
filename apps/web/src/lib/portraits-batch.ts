import { and, eq, inArray } from "@lorsain/db/drizzle";
import { politicians, portraitVariants } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";

export type PortraitVariantSize = "80w" | "200w" | "400w";

export type PortraitResolveOptions = {
  /** Preferred delivered size; falls back to 200w eligibility check. */
  variant?: PortraitVariantSize;
  /**
   * When set, pending (active) portraits for politicians owned by this account
   * are included for owner preview. Never exposes pending portraits of others.
   */
  viewerAccountId?: string | null;
};

export type PortraitResolution = {
  url: string | null;
  status: "approved" | "pending" | "rejected" | "missing" | "npc";
  isOwnerPreview: boolean;
};

function portraitAssetUrl(portraitKey: string, variant: string): string {
  const parts = portraitKey.split("/");
  const politicianId = parts[1];
  const hash = parts[2];
  return `/api/portraits/asset/${politicianId}/${hash}/${variant}.webp`;
}

export { portraitAssetUrl as buildPortraitAssetUrl };

/**
 * Authoritative public portrait map: approved + active only.
 * Does not bypass moderation. Prefer this for directories, candidates, feeds.
 */
export async function getApprovedPortraitUrls(
  politicianIds: string[],
  opts?: { variant?: PortraitVariantSize },
): Promise<Map<string, string>> {
  const resolved = await resolvePortraitUrls(politicianIds, {
    variant: opts?.variant ?? "200w",
  });
  const out = new Map<string, string>();
  for (const [id, row] of resolved) {
    if (row.url && row.status === "approved") out.set(id, row.url);
  }
  return out;
}

/**
 * Full resolution policy for one or many politicians.
 * - Approved active → public URL
 * - Pending active → URL only when viewer owns that politician
 * - Rejected / inactive / NPC / missing → no URL
 */
export async function resolvePortraitUrls(
  politicianIds: string[],
  opts: PortraitResolveOptions = {},
): Promise<Map<string, PortraitResolution>> {
  const out = new Map<string, PortraitResolution>();
  const ids = [...new Set(politicianIds.filter(Boolean))];
  const variant = opts.variant ?? "200w";
  for (const id of ids) {
    out.set(id, { url: null, status: "missing", isOwnerPreview: false });
  }
  if (!ids.length) return out;

  const db = getDb();
  const rows = await db
    .select({
      id: politicians.id,
      portraitKey: politicians.portraitKey,
      isNpc: politicians.isNpc,
    })
    .from(politicians)
    .where(inArray(politicians.id, ids));

  for (const r of rows) {
    if (r.isNpc) {
      out.set(r.id, { url: null, status: "npc", isOwnerPreview: false });
    }
  }

  const eligible = rows.filter((r) => r.portraitKey && !r.isNpc);
  if (!eligible.length) return out;

  const variants = await db
    .select({
      politicianId: portraitVariants.politicianId,
      moderationStatus: portraitVariants.moderationStatus,
      isActive: portraitVariants.isActive,
    })
    .from(portraitVariants)
    .where(
      and(
        inArray(
          portraitVariants.politicianId,
          eligible.map((r) => r.id),
        ),
        eq(portraitVariants.variant, variant),
        eq(portraitVariants.isActive, true),
      ),
    );

  const byPol = new Map(variants.map((v) => [v.politicianId, v]));

  let ownedIds = new Set<string>();
  if (opts.viewerAccountId) {
    const { accountOwnership } = await import("@lorsain/db/schema");
    const { isNull } = await import("@lorsain/db/drizzle");
    const owned = await db
      .select({ politicianId: accountOwnership.politicianId })
      .from(accountOwnership)
      .where(
        and(
          eq(accountOwnership.accountId, opts.viewerAccountId),
          isNull(accountOwnership.releasedAt),
          inArray(
            accountOwnership.politicianId,
            eligible.map((r) => r.id),
          ),
        ),
      );
    ownedIds = new Set(owned.map((o) => o.politicianId));
  }

  for (const r of eligible) {
    const v = byPol.get(r.id);
    if (!v || !r.portraitKey) {
      out.set(r.id, { url: null, status: "missing", isOwnerPreview: false });
      continue;
    }
    if (v.moderationStatus === "approved") {
      out.set(r.id, {
        url: portraitAssetUrl(r.portraitKey, variant),
        status: "approved",
        isOwnerPreview: false,
      });
      continue;
    }
    if (v.moderationStatus === "pending") {
      const isOwner = ownedIds.has(r.id);
      out.set(r.id, {
        url: isOwner ? portraitAssetUrl(r.portraitKey, variant) : null,
        status: "pending",
        isOwnerPreview: isOwner,
      });
      continue;
    }
    out.set(r.id, { url: null, status: "rejected", isOwnerPreview: false });
  }

  return out;
}

/** Single-politician helper matching the batch policy. */
export async function resolvePortraitUrl(
  politicianId: string,
  opts: PortraitResolveOptions = {},
): Promise<PortraitResolution> {
  const map = await resolvePortraitUrls([politicianId], opts);
  return map.get(politicianId) ?? { url: null, status: "missing", isOwnerPreview: false };
}
