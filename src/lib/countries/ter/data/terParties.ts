import type { PartySeed } from "@/lib/seeds/reference/politicalParties";
import type { MajorDefaultParty } from "@/lib/seeds/defaultPartyTiers";
import canon from "./terena_parties.json";

/**
 * Terena membership parties from V1 canon (`terena_parties.json`).
 * Country seed data covers the vacant 2027 fallback and the unshipped 2028 draft.
 * Independents (IND) are an electoral aggregate, not a membership party — omitted.
 */
export const TER_PARTY_SLUGS = {
  labour: "ter_labour",
  nationalUnion: "ter_national_union",
  civicReform: "ter_civic_reform",
  greenAlliance: "ter_green_alliance",
  regionalLeague: "ter_regional_league",
  peoplesMovement: "ter_peoples_movement",
} as const;

export const TER_MAJOR_DEFAULT_PARTIES: MajorDefaultParty[] = [
  { abbr: "LAB", presets: ["2027-default", "2028-default"] },
  { abbr: "NU", presets: ["2027-default", "2028-default"] },
  { abbr: "CR", presets: ["2027-default", "2028-default"] },
];

function terParty(
  seedOrder: number,
  abbreviation: string,
  economicPosition: number,
  socialPosition: number,
  treasury: number
): PartySeed {
  const canonical = canon.parties.find(
    (party) => party.short === abbreviation && party.organization_type === "membership_party"
  );
  if (!canonical) throw new Error(`Missing canonical membership party: ${abbreviation}`);
  return {
    seedOrder,
    countryId: "TER",
    name: canonical.name,
    abbreviation,
    color: canonical.color,
    economicPosition,
    socialPosition,
    memberCount: 0,
    isDefault: true,
    treasury,
    nationalTaxRate: 0,
    politicalStrength: 0,
    chairId: null,
    viceChairId: null,
    treasurerId: null,
    committeeIds: [],
    createdBy: null,
    validForPresets: ["2027-default", "2028-default"],
  };
}

/** Membership parties use canonical labels and native seed settings. */
export const terParties: PartySeed[] = [
  terParty(1, "LAB", -2, -1, 1_000_000),
  terParty(2, "NU", 2, 1, 950_000),
  terParty(3, "CR", 0, -2, 700_000),
  terParty(4, "GRN", -2, -3, 450_000),
  terParty(5, "RL", 1, 1, 400_000),
  terParty(6, "PM", -1, 3, 350_000),
];
