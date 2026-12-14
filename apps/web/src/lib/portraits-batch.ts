import { and, eq, inArray } from "@lorsain/db/drizzle";
import { politicians, portraitVariants } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";

export type PortraitVariantSize = "80w" | "200w" | "400w";

export type PortraitResolveOptions = {
  /** Preferred delivered size; falls back to 200w, then any available active variant. */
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
  /** Size actually used after fallback. */
  deliveredVariant?: string;
};

function portraitAssetUrl(portraitKey: string, variant: string): string {
  const parts = portraitKey.split("/");
  const politicianId = parts[1];
  const hash = parts[2];
  return `/api/portraits/asset/${politicianId}/${hash}/${variant}.webp`;
}

/** Build asset URL from a stored variant key when it matches the canonical layout. */
export function portraitAssetUrlFromStorageKey(storageKey: string | null | undefined): string | null {
  if (!storageKey) return null;
  const m = storageKey.match(/^portraits\/([^/]+)\/([^/]+)\/(80w|200w|400w)\.webp$/);
  if (!m) return null;
  return `/api/portraits/asset/${m[1]}/${m[2]}/${m[3]}.webp`;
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

type VariantRow = {
  politicianId: string;
  moderationStatus: string;
  isActive: boolean;
  variant: string;
  storageKey: string | null;
};

function pickVariantRow(
  rows: VariantRow[],
  preferred: PortraitVariantSize,
  statuses: string[],
  opts?: { requireActive?: boolean },
) {
  const requireActive = opts?.requireActive !== false;
  const order: string[] = [preferred];
  if (preferred !== "200w") order.push("200w");
  for (const size of ["400w", "80w", "200w"]) {
    if (!order.includes(size)) order.push(size);
  }
  const pool = rows.filter(
    (r) => statuses.includes(r.moderationStatus) && (!requireActive || r.isActive),
  );
  for (const size of order) {
    const hit = pool.find((r) => r.variant === size);
    if (hit) return hit;
  }
  return pool[0] ?? null;
}

function urlForVariant(row: VariantRow, fallbackPortraitKey: string | null): string | null {
  const fromStorage = portraitAssetUrlFromStorageKey(row.storageKey);
  if (fromStorage) return fromStorage;
  if (fallbackPortraitKey) return portraitAssetUrl(fallbackPortraitKey, row.variant);
  return null;
}

/**
 * Full resolution policy for one or many politicians.
 * - Approved active → public URL (preferred even when a newer pending upload exists)
 * - Pending active → URL only when viewer owns that politician
 * - Rejected / inactive / NPC / missing → no URL
 *
 * Size fallback: requested → 200w → any other matching active variant.
 * URL prefers storageKey so a pending replacement that updated politicians.portraitKey
 * does not hide the still-active approved asset.
 */
export async function resolvePortraitUrls(
  politicianIds: string[],
  opts: PortraitResolveOptions = {},
): Promise<Map<string, PortraitResolution>> {
  const out = new Map<string, PortraitResolution>();
  const ids = [...new Set(politicianIds.filter(Boolean))];
  const preferred = opts.variant ?? "200w";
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

  // NPCs may receive pre-approved system atlas portraits. Without an approved
  // variant they remain status "npc" (initials). Humans keep pending owner preview.
  const humanIds = rows.filter((r) => !r.isNpc).map((r) => r.id);

  const variants = await db
    .select({
      politicianId: portraitVariants.politicianId,
      moderationStatus: portraitVariants.moderationStatus,
      isActive: portraitVariants.isActive,
      variant: portraitVariants.variant,
      storageKey: portraitVariants.storageKey,
    })
    .from(portraitVariants)
    .where(inArray(portraitVariants.politicianId, ids));

  const byPol = new Map<string, VariantRow[]>();
  for (const v of variants) {
    const list = byPol.get(v.politicianId) ?? [];
    list.push(v);
    byPol.set(v.politicianId, list);
  }

  // System NPCs: approved variants only (never pending).
  for (const r of rows) {
    if (!r.isNpc) continue;
    const list = byPol.get(r.id) ?? [];
    const approved =
      pickVariantRow(list, preferred, ["approved"], { requireActive: true }) ??
      pickVariantRow(list, preferred, ["approved"], { requireActive: false });
    if (approved) {
      const url = urlForVariant(approved, r.portraitKey);
      out.set(r.id, {
        url,
        status: url ? "approved" : "npc",
        isOwnerPreview: false,
        deliveredVariant: url ? approved.variant : undefined,
      });
    } else {
      out.set(r.id, { url: null, status: "npc", isOwnerPreview: false });
    }
  }

  if (!humanIds.length) return out;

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
          inArray(accountOwnership.politicianId, humanIds),
        ),
      );
    ownedIds = new Set(owned.map((o) => o.politicianId));
  }

  for (const r of rows.filter((row) => !row.isNpc)) {
    const list = byPol.get(r.id) ?? [];
    const isOwner = ownedIds.has(r.id);

    // Public: prefer active approved; fall back to inactive approved so a pending
    // replacement that previously deactivated public art still displays.
    const approved =
      pickVariantRow(list, preferred, ["approved"], { requireActive: true }) ??
      pickVariantRow(list, preferred, ["approved"], { requireActive: false });
    if (approved) {
      const url = urlForVariant(approved, r.portraitKey);
      out.set(r.id, {
        url,
        status: url ? "approved" : "missing",
        isOwnerPreview: false,
        deliveredVariant: url ? approved.variant : undefined,
      });
      // Owner preview of a newer pending upload overrides display for the owner only.
      if (isOwner) {
        const pending = pickVariantRow(list, preferred, ["pending"]);
        if (pending) {
          const pendingUrl = urlForVariant(pending, r.portraitKey);
          if (pendingUrl) {
            out.set(r.id, {
              url: pendingUrl,
              status: "pending",
              isOwnerPreview: true,
              deliveredVariant: pending.variant,
            });
          }
        }
      }
      continue;
    }

    const pending = pickVariantRow(list, preferred, ["pending"]);
    if (pending) {
      if (isOwner) {
        const url = urlForVariant(pending, r.portraitKey);
        out.set(r.id, {
          url,
          status: "pending",
          isOwnerPreview: Boolean(url),
          deliveredVariant: url ? pending.variant : undefined,
        });
      } else {
        out.set(r.id, { url: null, status: "pending", isOwnerPreview: false });
      }
      continue;
    }

    const rejected = list.some((v) => v.isActive && v.moderationStatus === "rejected");
    out.set(r.id, {
      url: null,
      status: rejected ? "rejected" : "missing",
      isOwnerPreview: false,
    });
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
