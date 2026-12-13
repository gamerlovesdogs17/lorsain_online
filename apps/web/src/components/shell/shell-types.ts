export type ShellPlayer = {
  fullName: string;
  initials: string;
  partyShort: string | null;
  partyColor: string;
  constituencyLabel: string | null;
  /** Politician profile slug when owned; null if account has no politician yet. */
  slug?: string | null;
  politicianId?: string | null;
  portraitUrl?: string | null;
  hasPolitician?: boolean;
  partyId?: string | null;
  /** Canonical party id for `/parties/[canonId]` links. */
  partyCanonId?: string | null;
  homeConstituencyId?: string | null;
};

export function normalizeShellPlayer(player: ShellPlayer): ShellPlayer {
  return {
    ...player,
    slug: player.slug ?? null,
    politicianId: player.politicianId ?? null,
    portraitUrl: player.portraitUrl ?? null,
    hasPolitician: player.hasPolitician ?? Boolean(player.slug),
    partyId: player.partyId ?? null,
    partyCanonId: player.partyCanonId ?? null,
    homeConstituencyId: player.homeConstituencyId ?? null,
  };
}
