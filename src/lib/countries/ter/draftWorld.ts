import type { WorldEntityManifestEntry } from "@/lib/world/worldEntityManifest";

export const TER_DRAFT_WORLD_BLOCKERS = [
  "Native isolated development initialization is separate from shipping and processing qualification.",
  "Constitutional nomination, Assembly transition and civil-day succession hosts are incomplete.",
  "Ministry appropriations and essential continuing supply are not integrated.",
  "Sustainable fiscal continuation requires settled maturity claims and funded refinancing counterparties.",
  "Native standing infrastructure effects do not qualify a physical national dispatch market.",
  "Only bounded isolated opening turns are qualified; autonomous institutional processing remains closed.",
  "Ordinary character admission and persistent player gameplay are not demonstrated.",
] as const;

/** Presence and intended simulation depth do not confer initialization or admission readiness. */
export function terenaDraftWorldEntry(facts: {
  region: WorldEntityManifestEntry["region"];
  memberSinceYear: number | undefined;
}): WorldEntityManifestEntry {
  return {
    entityId: "TER",
    countryId: "TER",
    presetId: "2028-default",
    displayName: "Republic of Terena",
    status: "sovereign",
    region: facts.region,
    simulationTier: "full-autonomous",
    economicArchetype: "market",
    sphere: { canSponsor: false, relationships: [] },
    lifecycle: { transitionRuleIds: [] },
    recognition: { status: "widely-recognized" },
    un: { state: "admitted", memberSinceYear: facts.memberSinceYear },
    readiness: {
      autonomous: "blocked",
      player: "blocked",
      hardBlockers: [...TER_DRAFT_WORLD_BLOCKERS],
      flavorGaps: [],
    },
    legacyAccess: "hidden",
    legacyStatus: "coming-soon",
  };
}
