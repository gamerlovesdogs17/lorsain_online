import type { Branch } from "@/lib/constants/military";
import type { CountryConfig } from "@/lib/constants/countries";

/**
 * Terena institutions as pure data (coming-soon Dual-Mandate presidential republic).
 * Keep free of value imports. Exact STV / national RCV / suspensive-veto rules land in R3;
 * electionSystems use the closest authored AHD methods for now.
 */
export const TER_CONFIG: CountryConfig = {
  id: "TER",
  name: "Republic of Terena",
  flagEmoji: "🟦",
  code: "TER",
  socialAxisBaseline: 0,
  regionLabel: "Province",
  regionLabelPlural: "Provinces",
  executiveTitle: "President",
  headOfStateTitle: "President",
  executiveRealmPhrase: "Terena",
  governmentType: "presidential",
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
    seatsContested: "all",
    singleMemberConstituencies: false,
    snapElectionsAllowed: false,
  },
  electionSystems: {
    // Closest authored methods: STV ≈ IE-style multi-seat PR; national RCV ≈ FPTP until R3.
    lowerChamber: "pr_hareQuota",
    headOfGovernment: "fptp",
    headOfState: "fptp",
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
    {
      key: "centralBankChair",
      label: "Central Bank Governor",
      labelPlural: "Central Bank Governors",
      isExecutive: false,
      isSubNational: false,
      termYears: 6,
      actionBonus: 3,
      partyStrengthWeight: 0,
    },
  ],
  majorPartyIds: ["LAB", "NU", "CR"],
  partyCreationNPPs: {
    statesRequired: 2,
    lockHomeState: false,
    nppsPerState: 1,
  },
  executiveTermLimit: {
    officeKey: "president",
    maxTermsPerCharacter: 2,
    blocksRunningMateSelection: false,
  },
  centralBank: {
    name: "Central Bank of Terena",
    abbreviation: "CBT",
    chairTitle: "Central Bank Governor",
    defaultPrimeRate: 3,
  },
  exchangeName: "Valen Exchange",
  usdExchangeRate: 1,
  currencyCode: "TRN",
  fiscalYearStartTurnInYear: 40,
  financeMinisterCabinetId: "minister_of_finance",
  status: "coming-soon",
  tagline:
    "A Dual-Mandate presidential republic: an elected President and a 420-seat STV National Assembly, capital Valen.",
  descriptor:
    "The Republic of Terena is a Dual-Mandate presidential republic. The President is head of state and chief executive (5-year term, national RCV); the unicameral National Assembly holds 420 seats elected by STV.",
  entryPath: "/country/ter",
  overviewPath: "/country/ter",
  mapPath: "/country/ter/map",
  executivePath: "/country/ter/executive",
  executiveLabel: "Presidency",
  centralGovernmentLabel: "Federal Transfers",
};

export const TER_MILITARY_BRANCHES: Branch[] = [
  {
    id: "army",
    name: "Army",
    abbr: "TA",
    domain: "ground",
  },
  {
    id: "navy",
    name: "Navy",
    abbr: "TN",
    domain: "naval",
  },
  {
    id: "airforce",
    name: "Air Force",
    abbr: "TAF",
    domain: "air",
  },
];

export const TER_CABINET_SEAT_IDS = {
  energy: undefined,
  infrastructure: undefined,
  defense: "minister_of_defence",
  foreignAffairs: "minister_of_foreign_affairs",
  tradeMinister: "minister_of_trade_industry",
} as const;

export const TER_MILITARY_SCALE = 1;
