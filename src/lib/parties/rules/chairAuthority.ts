export function partyChairAuthority(party: {
  chairId: string | null;
  chairNppId?: string | null;
  viceChairId: string | null;
}) {
  if (party.chairId) return { kind: "player" as const, id: party.chairId, acting: false };
  if (party.chairNppId) return { kind: "npp" as const, id: party.chairNppId, acting: false };
  return party.viceChairId
    ? { kind: "player" as const, id: party.viceChairId, acting: true }
    : null;
}

/**
 * True when an NPC holds the party chair. A player chair (`chairId`) always
 * takes precedence, so a stale `chairNppId` left beside it never grants an NPC
 * incumbent status, candidacy standing or chair authority.
 */
export function nppHoldsPartyChair(
  party: { chairId?: unknown; chairNppId?: unknown },
  nppId: unknown
): boolean {
  if (party.chairId != null) return false;
  if (party.chairNppId == null || nppId == null) return false;
  return String(party.chairNppId) === String(nppId);
}
