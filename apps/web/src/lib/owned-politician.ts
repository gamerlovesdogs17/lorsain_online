import { and, eq, isNull } from "@lorsain/db/drizzle";
import {
  accountOwnership,
  assemblySeats,
  parties,
  partyMemberships,
  politicians,
  portraitVariants,
} from "@lorsain/db/schema";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";
import { getDb } from "@/lib/db";
import { initialsFromName } from "@/lib/slug";
import type { ShellPlayer } from "@/components/shell/shell-types";

export async function getOwnedPolitician(accountId: string) {
  const db = getDb();
  const rows = await db
    .select({
      id: politicians.id,
      fullName: politicians.fullName,
      slug: politicians.slug,
      isNpc: politicians.isNpc,
      homeConstituencyId: politicians.homeConstituencyId,
      portraitKey: politicians.portraitKey,
      bio: politicians.bio,
    })
    .from(accountOwnership)
    .innerJoin(politicians, eq(accountOwnership.politicianId, politicians.id))
    .where(and(eq(accountOwnership.accountId, accountId), isNull(accountOwnership.releasedAt)))
    .limit(1);
  const row = rows[0];
  if (!row || row.isNpc) return null;
  return row;
}

function portraitAssetUrl(portraitKey: string, variant: string): string {
  const parts = portraitKey.split("/");
  const politicianId = parts[1];
  const hash = parts[2];
  return `/api/portraits/asset/${politicianId}/${hash}/${variant}.webp`;
}

/** Public approved portrait URL, or null if pending/missing. */
export async function getApprovedPortraitUrl(politicianId: string, portraitKey: string | null) {
  if (!portraitKey) return null;
  const db = getDb();
  const variants = await db
    .select({ id: portraitVariants.id })
    .from(portraitVariants)
    .where(
      and(
        eq(portraitVariants.politicianId, politicianId),
        eq(portraitVariants.isActive, true),
        eq(portraitVariants.variant, "200w"),
        eq(portraitVariants.moderationStatus, "approved"),
      ),
    )
    .limit(1);
  if (!variants[0]) return null;
  return portraitAssetUrl(portraitKey, "200w");
}

/**
 * Shared shell identity for authenticated pages.
 * Prefer politician name/party/home — never substitute username when a politician exists.
 */
export async function getShellPlayer(
  accountId: string,
  usernameFallback?: string | null,
): Promise<ShellPlayer | null> {
  try {
    const owned = await getOwnedPolitician(accountId);
    if (!owned) {
      if (!usernameFallback) return null;
      return {
        fullName: usernameFallback,
        initials: usernameFallback.slice(0, 2).toUpperCase(),
        partyShort: null,
        partyColor: "#5a7d8c",
        constituencyLabel: null,
        slug: null,
        politicianId: null,
        portraitUrl: null,
        hasPolitician: false,
        partyId: null,
        homeConstituencyId: null,
      };
    }

    const db = getDb();
    const mem = await db
      .select({
        partyId: parties.id,
        short: parties.shortName,
        color: parties.colorHex,
      })
      .from(partyMemberships)
      .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
      .where(and(eq(partyMemberships.politicianId, owned.id), isNull(partyMemberships.leftAt)))
      .limit(1);

    let constituencyLabel: string | null = null;
    const seat = await db
      .select({ constituencyId: assemblySeats.constituencyId })
      .from(assemblySeats)
      .where(and(eq(assemblySeats.politicianId, owned.id), isNull(assemblySeats.vacatedAt)))
      .limit(1);
    if (seat[0]) {
      constituencyLabel = constituencyDisplayName(seat[0].constituencyId);
    } else if (owned.homeConstituencyId) {
      constituencyLabel = constituencyDisplayName(owned.homeConstituencyId);
    }

    const portraitUrl = await getApprovedPortraitUrl(owned.id, owned.portraitKey);

    return {
      fullName: owned.fullName,
      initials: initialsFromName(owned.fullName),
      partyShort: mem[0]?.short ?? null,
      partyColor: mem[0]?.color ?? "#5a7d8c",
      constituencyLabel,
      slug: owned.slug,
      politicianId: owned.id,
      portraitUrl,
      hasPolitician: true,
      partyId: mem[0]?.partyId ?? null,
      homeConstituencyId: owned.homeConstituencyId,
    };
  } catch {
    if (!usernameFallback) return null;
    return {
      fullName: usernameFallback,
      initials: usernameFallback.slice(0, 2).toUpperCase(),
      partyShort: null,
      partyColor: "#5a7d8c",
      constituencyLabel: null,
      slug: null,
      politicianId: null,
      portraitUrl: null,
      hasPolitician: false,
      partyId: null,
      homeConstituencyId: null,
    };
  }
}
