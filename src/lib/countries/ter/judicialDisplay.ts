const NO_PARTY = new Set(["", "independent", "nonpartisan", "none"]);

function hasParty(party: string | null | undefined): party is string {
  return Boolean(party && !NO_PARTY.has(party.trim().toLowerCase()));
}

/** Article VIII: serving Justices hold no party membership. */
export function justicePartyLabel(party: string | null | undefined): string {
  if (!hasParty(party)) return "No party while serving";
  return `Former party: ${party.trim()} (no party while serving)`;
}

export function justiceNomineePartyLabel(party: string | null | undefined): string {
  if (!hasParty(party)) return "No party affiliation";
  return `Formerly ${party.trim()}; no party affiliation now`;
}
