/**
 * Selective Terena portrait policy. Major officeholders and a bounded set of
 * established opening politicians qualify; ordinary members and newly generated
 * NPCs stay portraitless unless an administrator assigns a photo explicitly.
 */
export const TERENA_PORTRAIT_LEADERSHIP_ROLES: ReadonlySet<string> = new Set([
  "president",
  "assembly_speaker",
  "minister",
  "party_leader",
  "floor_leader",
  "whip",
  "committee_chair",
  "chief_justice",
  "constitutional_court_judge",
  "governor",
  "mayor",
  "faction_chair",
]);

/** Established ordinary politicians in the canonical opening roster. */
export const TERENA_PORTRAIT_ESTABLISHED_ROLES: ReadonlySet<string> = new Set(["notable"]);

export function isTerenaPortraitLeadershipRole(role: string): boolean {
  return TERENA_PORTRAIT_LEADERSHIP_ROLES.has(role);
}

export function isTerenaPortraitEstablishedRole(role: string): boolean {
  return TERENA_PORTRAIT_ESTABLISHED_ROLES.has(role);
}

/** True when an opening figure holds a qualifying leadership or established role. */
export function qualifiesOpeningFigureForPortrait(person: {
  roles?: ReadonlyArray<{ type?: string | null }> | null;
}): boolean {
  return Boolean(
    person.roles?.some(
      (role) =>
        typeof role.type === "string" &&
        (isTerenaPortraitLeadershipRole(role.type) || isTerenaPortraitEstablishedRole(role.type))
    )
  );
}
