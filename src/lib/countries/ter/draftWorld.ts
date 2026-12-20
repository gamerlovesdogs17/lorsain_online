import type { WorldEntityManifestEntry } from "@/lib/world/worldEntityManifest";

export const TER_DRAFT_WORLD_BLOCKERS = [
  "Native isolated development initialization is separate from shipping and processing qualification.",
  "Constitutional nomination, Assembly transition and civil-day succession hosts are incomplete.",
  "Isolated enacted appropriations do not yet qualify the annual boundary or general continuing government.",
  "Finite funded refinancing and recurring cash have bounded evidence, not indefinite fiscal sustainability.",
  "Native standing infrastructure effects do not qualify a physical national dispatch market.",
  "Only bounded isolated opening turns are qualified; autonomous institutional processing remains closed.",
  "Full autonomous institutions, shipping and production promotion remain blocked; only qualified Internal Alpha 1 player worlds may open.",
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
