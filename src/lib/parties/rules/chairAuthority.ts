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
