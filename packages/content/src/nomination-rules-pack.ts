import rulesJson from "../terena/terena_nomination_rules.json" with { type: "json" };

export type NominationRulePack = {
  id: string;
  partyId: string;
  method: string;
  memberWeight?: number;
  automaticIncumbentRenomination?: boolean;
  entryRequirements?: Record<string, unknown>;
  raw: Record<string, unknown>;
};

type RawRule = {
  id: string;
  party_id?: string;
  method?: string;
  member_weight?: number;
  automatic_incumbent_renomination?: boolean;
  entry_requirements?: Record<string, unknown>;
  [key: string]: unknown;
};

export const NOMINATION_RULES_PACK: NominationRulePack[] = (
  (rulesJson as { rules: RawRule[] }).rules ?? []
).map((r) => ({
  id: r.id,
  partyId: String(r.party_id ?? ""),
  method: String(r.method ?? ""),
  memberWeight: r.member_weight,
  automaticIncumbentRenomination: r.automatic_incumbent_renomination,
  entryRequirements: r.entry_requirements,
  raw: r as Record<string, unknown>,
}));

export function getNominationRulePack(partyId: string): NominationRulePack | undefined {
  return NOMINATION_RULES_PACK.find((r) => r.partyId === partyId || r.id.includes(partyId));
}
