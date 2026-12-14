import type { PartySeed } from "@/lib/seeds/reference/politicalParties";
import type { MajorDefaultParty } from "@/lib/seeds/defaultPartyTiers";

/**
 * Terena membership parties from V1 canon (`terena_parties.json`).
 * Seeded under vacant AHD `2027-default` until a dedicated 2028 shipping preset exists.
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
  { abbr: "LAB", presets: ["2027-default"] },
  { abbr: "NU", presets: ["2027-default"] },
  { abbr: "CR", presets: ["2027-default"] },
];

function terParty(
  seedOrder: number,
  name: string,
  abbreviation: string,
  color: string,
  economicPosition: number,
  socialPosition: number,
  treasury: number
): PartySeed {
  return {
    seedOrder,
    countryId: "TER",
    name,
    abbreviation,
    color,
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
    validForPresets: ["2027-default"],
  };
}

/** Opening board approximate assembly shares from canon (420 seats). */
export const terParties: PartySeed[] = [
  terParty(1, "Labour Party", "LAB", "#c94b4b", -2, -1, 1_000_000),
  terParty(2, "National Union", "NU", "#496f9d", 2, 1, 950_000),
  terParty(3, "Civic Reform Party", "CR", "#d2a845", 0, -2, 700_000),
  terParty(4, "Green Alliance", "GRN", "#5e9c68", -2, -3, 450_000),
  terParty(5, "Regional League", "RL", "#8b7655", 1, 1, 400_000),
  terParty(6, "People's Movement", "PM", "#86639a", -1, 3, 350_000),
];
