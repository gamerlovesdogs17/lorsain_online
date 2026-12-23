import type { LegislativeProcess } from "@/lib/legislature/process";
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
      description: "420 members elected by STV across 48 districts (Terena Constitution).",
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
      key: "governor",
      label: "Provincial Governor",
      labelPlural: "Provincial Governors",
      isExecutive: false,
      isSubNational: true,
      termYears: 4,
      actionBonus: 2,
      partyStrengthWeight: 1,
    },
    {
      key: "speaker",
      label: "Speaker of the National Assembly",
      labelPlural: "Assembly Speakers",
      isExecutive: false,
      isSubNational: false,
      actionBonus: 0,
      partyStrengthWeight: 0,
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
    defaultPrimeRate: 4.5,
  },
  exchangeName: "Valen Exchange",
  usdExchangeRate: 0.5,
  currencyCode: "TRN",
  fiscalYearStartTurnInYear: 40,
  financeMinisterCabinetId: "minister_of_finance",
  status: "coming-soon",
  heroImage: "/brand/terena-seal.svg",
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
  energy: "minister_of_energy",
  infrastructure: "minister_of_transport",
  defense: "minister_of_defence",
  foreignAffairs: "minister_of_foreign_affairs",
  tradeMinister: "minister_of_economy",
} as const;

export const TER_MILITARY_SCALE = 1;

export const TER_LEGISLATIVE_PROCESS: LegislativeProcess = {
  executive: {
    title: "President",
    canVeto: true,
    signLabel: "Sign into law",
    vetoLabel: "Return with objections",
    signNote: "The President may return an ordinary bill once.",
    override: {
      threshold: "Two thirds of the Assembly",
      body: "National Assembly",
      note: "280 of 420 Assembly seats can repass a returned bill. Repassed legislation becomes law without a second presidential decision.",
    },
  },
  upperNote: null,
  dissolution: null,
  seatingStyle: "hemicycle",
  quirks: [
    {
      icon: "building",
      title: "Separate democratic mandates",
      body: "The President appoints Ministers. The Assembly controls legislation and public resources; it does not elect the executive.",
    },
  ],
};
