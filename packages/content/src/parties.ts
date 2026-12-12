import partiesJson from "../terena/terena_parties.json" with { type: "json" };

export type CanonParty = {
  id: string;
  name: string;
  short: string;
  color: string;
  assembly_seats: number;
  position: string;
  organization_type?: string;
  nomination_rule_id?: string;
  notes?: string;
  factions: Array<{
    id: string;
    name: string;
    share: number;
    description: string;
    party_id: string;
  }>;
};

export const CANON_PARTIES = partiesJson.parties as CanonParty[];

export const ASSEMBLY_SEAT_TOTAL = CANON_PARTIES.reduce(
  (sum, p) => sum + p.assembly_seats,
  0,
);

export const MAJORITY_THRESHOLD = Math.floor(ASSEMBLY_SEAT_TOTAL / 2) + 1;

export function getPartyByShort(short: string): CanonParty | undefined {
  return CANON_PARTIES.find((p) => p.short === short);
}

export function getPartyById(id: string): CanonParty | undefined {
  return CANON_PARTIES.find((p) => p.id === id);
}