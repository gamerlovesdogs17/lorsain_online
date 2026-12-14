/**
 * DRAFT — not imported by COUNTRY_CONFIGS.
 * Target CountryId: "TER" (Republic of Terena).
 * Canon: packages/content/terena (V1) → ./data/
 *
 * Government closest AHD enum: presidential (elected president is HoS + chief executive;
 * unicameral STV assembly). Exact Dual-Mandate / RCV / suspensive-veto rules land in R3.
 */

export const TER_DRAFT_CONFIG = {
  id: "TER" as const,
  name: "Republic of Terena",
  code: "TER",
  status: "coming-soon" as const,
  capital: "Valen",
  regionLabel: "Province",
  regionLabelPlural: "Provinces",
  executiveTitle: "President",
  headOfStateTitle: "President",
  executiveRealmPhrase: "Terena",
  governmentType: "presidential" as const,
  governmentTypeLabel: "Dual-Mandate Republic",
  coalitionThreshold: 211,
  legislature: {
    name: "National Assembly",
    path: "/country/ter/legislature",
    bicameral: false,
    lowerChamber: {
      key: "terAssembly",
      name: "National Assembly",
      shortName: "Assembly",
      seats: 420,
      description:
        "420 members elected by STV across 48 constituencies (Terena Constitution).",
      elected: true,
    },
  },
  lowerElectionSystem: {
    termYears: 4,
    seatsContested: "all" as const,
    singleMemberConstituencies: false,
    snapElectionsAllowed: false,
  },
  electionSystems: {
    lowerChamber: "stv",
    headOfGovernment: "national_rcv",
    headOfState: "national_rcv",
  },
  officeTypes: [
    {
      key: "president",
      label: "President",
      labelPlural: "Presidents",
      isExecutive: true,
      isHeadOfState: true,
      isSubNational: false,
      termYears: 5,
      termLimit: 2,
      actionBonus: 4,
      partyStrengthWeight: 1,
    },
    {
      key: "terAssembly",
      label: "Assembly Member",
      labelPlural: "Assembly Members",
      chamberKey: "terAssembly",
      isExecutive: false,
      isSubNational: false,
      termYears: 4,
      actionBonus: 1,
      partyStrengthWeight: 0.85,
    },
  ],
  geographySummary: {
    provinces: 20,
    capitalDistrict: "FDV",
    constituencies: 48,
    population: 72_000_000,
    scenarioStart: "2028-01-01",
  },
};
