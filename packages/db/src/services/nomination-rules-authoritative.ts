import { getPartyById } from "@lorsain/content/parties";
import { getNominationRule } from "@lorsain/content/party-rules";
import { getNominationRulePack, NOMINATION_RULES_PACK } from "@lorsain/content/nomination-rules-pack";

/** Public summary of a party's nomination procedure (no hidden coefficients). */
export function describePartyNomination(canonPartyId: string) {
  const party = getPartyById(canonPartyId);
  if (!party) return null;
  const meta = getNominationRule(party);
  const pack = getNominationRulePack(canonPartyId) ?? NOMINATION_RULES_PACK.find((r) => r.id === meta.ruleId);
  return {
    partyId: canonPartyId,
    partyName: party.name,
    ruleId: meta.ruleId,
    label: meta.label,
    description: meta.description,
    leadershipElectorate: meta.leadershipElectorate,
    nominationAuthority: meta.nominationAuthority,
    method: pack?.method ?? null,
    automaticIncumbentRenomination: pack?.automaticIncumbentRenomination ?? null,
    entryRequirements: pack?.entryRequirements ?? null,
  };
}

export function listAllNominationProcedures() {
  return NOMINATION_RULES_PACK.map((r) => describePartyNomination(r.partyId)).filter(Boolean);
}
