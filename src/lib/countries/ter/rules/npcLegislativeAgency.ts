export interface TerenaMinorSponsorshipInput {
  seatsByParty: Readonly<Record<string, number>>;
  /** Parties with at least one seated lower-chamber NPP who can sign a bill. */
  eligibleSponsorParties: ReadonlySet<string>;
  governingPartyId: string | null;
  oppositionPartyId: string | null;
  currentTurn: number;
}

const NON_PARTY_IDS = new Set(["independent", "nonpartisan"]);

/**
 * Pick one minor party to receive Terena's bounded backbench sponsorship slot.
 * Rotation is deterministic per turn so small parties get turns without a
 * per-party quota race.
 */
export function selectTerenaMinorSponsorshipParty(
  input: TerenaMinorSponsorshipInput
): string | null {
  if (!Number.isSafeInteger(input.currentTurn) || input.currentTurn < 1) return null;
  const eligible = Object.entries(input.seatsByParty)
    .filter(
      ([partyId, seats]) =>
        Number.isFinite(seats) &&
        seats > 0 &&
        !NON_PARTY_IDS.has(partyId) &&
        partyId !== input.governingPartyId &&
        partyId !== input.oppositionPartyId &&
        input.eligibleSponsorParties.has(partyId)
    )
    .map(([partyId]) => partyId)
    .sort((a, b) => a.localeCompare(b));
  if (eligible.length === 0) return null;
  return eligible[(input.currentTurn - 1) % eligible.length] ?? null;
}
