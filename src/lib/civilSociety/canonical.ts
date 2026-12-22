import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import organizationsData from "@/lib/countries/ter/data/terena_organizations.json";
import platformsData from "@/lib/countries/ter/data/terena_party_platforms.json";
import type {
  CivilSocietyCategory,
  CivilSocietyMediaProfile,
  CivilSocietyOrganization,
  CivilSocietyPriority,
} from "@/lib/db/types/civilSociety";

type CanonicalOrgRow = {
  id: string;
  name: string;
  type: string;
  lean: string;
  strength: number;
  issues: string[];
  lean_party_ids: string[];
};

type PlatformPack = { parties: Record<string, Record<string, number>> };

const CATEGORY_BY_CANONICAL: Record<
  string,
  {
    category: CivilSocietyCategory;
    shortName: string;
    description: string;
    constituencyLabel: string;
    regionIds: string[];
    linkedUnionSectorTypes?: string[];
    linkedSectorTypes?: string[];
    leadershipTitle: string;
    leadershipName: string;
  }
> = {
  ORG_TCL: {
    category: "union",
    shortName: "TCL",
    description:
      "The national labor confederation linking Terena's industry unions. It coordinates bargaining priorities, workplace safety and labor legislation.",
    constituencyLabel: "Union members across Terena's industry unions",
    regionIds: [],
    linkedUnionSectorTypes: [
      "agriculture",
      "chemical_industries",
      "construction",
      "defense",
      "energy",
      "extraction",
      "financial",
      "logistics",
      "manufacturing",
      "media",
      "real_estate",
      "retail",
      "technology",
      "telecommunications",
    ],
    leadershipTitle: "General Secretary",
    leadershipName: "Mirela Dorn",
  },
  ORG_MAN: {
    category: "employer_association",
    shortName: "Manufacturers",
    description:
      "The Federation of Manufacturers represents large industrial employers on trade, energy costs, employment rules and industrial policy.",
    constituencyLabel: "Industrial employers in manufacturing, energy, construction and extraction",
    regionIds: ["P09", "P05", "P02", "P11"],
    linkedSectorTypes: [
      "manufacturing",
      "energy",
      "chemical_industries",
      "construction",
      "extraction",
    ],
    leadershipTitle: "President",
    leadershipName: "Dario Voss",
  },
  ORG_FARM: {
    category: "agricultural",
    shortName: "Farmers Cooperative",
    description:
      "The National Farmers Cooperative organizes agricultural producers around prices, rural services, land use and trade rules.",
    constituencyLabel: "Agricultural producers and rural cooperatives",
    regionIds: ["P05", "P08", "P12", "P20"],
    linkedSectorTypes: ["agriculture"],
    leadershipTitle: "Chair",
    leadershipName: "Nerea Tal",
  },
  ORG_SMB: {
    category: "employer_association",
    shortName: "Small Business League",
    description:
      "The Small Business League speaks for shopkeepers, local firms and independent service businesses on taxes, credit and high street conditions.",
    constituencyLabel: "Small and independent businesses",
    regionIds: ["FDV", "P01", "P03", "P07", "P16"],
    linkedSectorTypes: ["retail", "real_estate", "technology", "media"],
    leadershipTitle: "President",
    leadershipName: "Tomas Rell",
  },
  ORG_CLF: {
    category: "civil_liberties",
    shortName: "Civil Liberties Forum",
    description:
      "The Civil Liberties Forum monitors rights, assembly, press freedom and the limits of executive power, and brings test cases before the courts.",
    constituencyLabel: "Civil rights supporters and civic activists",
    regionIds: ["FDV", "P01", "P03", "P09"],
    leadershipTitle: "Director",
    leadershipName: "Sana Oren",
  },
  ORG_CAN: {
    category: "environmental",
    shortName: "Climate Action Network",
    description:
      "The Climate Action Network campaigns for rapid decarbonization, public investment and affordable housing near transport corridors.",
    constituencyLabel: "Environmental members and community groups",
    regionIds: ["P01", "P04", "P08", "P14"],
    leadershipTitle: "Coordinator",
    leadershipName: "Ivo Marren",
  },
  ORG_VET: {
    category: "civic_institution",
    shortName: "Veterans Federation",
    description:
      "The Veterans Federation represents former service members on defense readiness, benefits and policy toward Vaskara.",
    constituencyLabel: "Veterans and service families",
    regionIds: ["FDV", "P02", "P09", "P11", "P17"],
    leadershipTitle: "National Commander",
    leadershipName: "Bren Kald",
  },
  ORG_MUNI: {
    category: "regional_advocacy",
    shortName: "Municipalities",
    description:
      "The Association of Municipalities represents provincial and local authorities on decentralization, housing and public services.",
    constituencyLabel: "Municipal governments and local ratepayers",
    regionIds: ["P04", "P06", "P10", "P13", "P15", "P18", "P19"],
    leadershipTitle: "Chair",
    leadershipName: "Lena Sorrel",
  },
  ORG_PORT: {
    category: "employer_association",
    shortName: "Maritime Council",
    description:
      "The Maritime Commerce Council represents ports, freight and shipping employers on trade, logistics and Concord integration.",
    constituencyLabel: "Ports, freight operators and shipping employers",
    regionIds: ["P01", "P08", "P10", "P18"],
    linkedSectorTypes: ["logistics", "retail"],
    leadershipTitle: "President",
    leadershipName: "Marek Solv",
  },
  ORG_PUB: {
    category: "union",
    shortName: "Public Service Union",
    description:
      "The Public Service Employees Union represents healthcare, emergency and public administration staff in collective bargaining with public employers.",
    constituencyLabel: "Public service and healthcare workers",
    regionIds: [],
    linkedUnionSectorTypes: ["healthcare"],
    leadershipTitle: "President",
    leadershipName: "Avelin Kor",
  },
  ORG_JIL: {
    category: "civic_institution",
    shortName: "Judicial Independence League",
    description:
      "The Judicial Independence League defends nonpartisan courts, judicial ethics and the rule of law in constitutional disputes.",
    constituencyLabel: "Legal professionals and institutional reform supporters",
    regionIds: ["FDV", "P01", "P03"],
    leadershipTitle: "Convenor",
    leadershipName: "Rovan Ellis",
  },
  ORG_BAR: {
    category: "professional_association",
    shortName: "Terenan Bar Association",
    description:
      "The Terenan Bar Association is the professional body for advocates and legal practitioners, active on courts, access to justice and individual rights.",
    constituencyLabel: "Advocates and legal practitioners",
    regionIds: ["FDV", "P02", "P05", "P09"],
    leadershipTitle: "President",
    leadershipName: "Celia Verrin",
  },
};

const MEDIA_OUTLETS: Array<{
  canonicalId: string;
  slug: string;
  name: string;
  shortName: string;
  description: string;
  constituencyLabel: string;
  regionIds: string[];
  issueIds: string[];
  leanPartyIds: string[];
  leadershipName: string;
  leadershipTitle: string;
  media: CivilSocietyMediaProfile;
}> = [
  {
    canonicalId: "MEDIA_VALEN_LEDGER",
    slug: "valen-ledger",
    name: "The Valen Ledger",
    shortName: "Valen Ledger",
    description:
      "An independent national daily based in the capital, covering government, courts, labor and the economy with a reform-minded editorial board.",
    constituencyLabel: "National readers and subscribers",
    regionIds: ["FDV", "P01", "P02", "P03", "P09"],
    issueIds: ["ISS_REFORM", "ISS_LABOR", "ISS_COURTS", "ISS_WELFARE"],
    leanPartyIds: ["PARTY_CR", "PARTY_LAB"],
    leadershipName: "Editor-in-Chief Dara Voss",
    leadershipTitle: "Editor-in-Chief",
    media: {
      ownership: "Independent reader-supported trust",
      editorialStance: -0.18,
      audienceSize: 1850000,
      reachRegionIds: ["FDV", "P01", "P02", "P03", "P09", "P16"],
      credibility: 78,
      reportingPriorities: ["ISS_LABOR", "ISS_REFORM", "ISS_COURTS", "ISS_WELFARE"],
      reportsPerTurn: 2,
      editorialsPerTurn: 1,
      licenseStatus: "licensed",
      editorialCapacity: 100,
    },
  },
  {
    canonicalId: "MEDIA_SOLENNE_HERALD",
    slug: "solenne-herald",
    name: "Solenne Herald",
    shortName: "Solenne Herald",
    description:
      "A regional daily owned by a Solenne media cooperative, known for provincial affairs, farming communities and practical local reporting.",
    constituencyLabel: "Provincial readers in the south and east",
    regionIds: ["P01", "P04", "P05", "P06", "P07", "P08"],
    issueIds: ["ISS_DECENT", "ISS_TRADE", "ISS_HOUSING", "ISS_CLIMATE"],
    leanPartyIds: ["PARTY_RL", "PARTY_NU"],
    leadershipName: "Editor Pieta Mara",
    leadershipTitle: "Editor",
    media: {
      ownership: "Solenne Media Cooperative",
      editorialStance: 0.24,
      audienceSize: 820000,
      reachRegionIds: ["P01", "P04", "P05", "P06", "P07", "P08", "P12", "P20"],
      credibility: 69,
      reportingPriorities: ["ISS_DECENT", "ISS_TRADE", "ISS_HOUSING", "ISS_CLIMATE"],
      reportsPerTurn: 1,
      editorialsPerTurn: 1,
      licenseStatus: "licensed",
      editorialCapacity: 100,
    },
  },
  {
    canonicalId: "MEDIA_NORTHMARCH_DISPATCH",
    slug: "northmarch-dispatch",
    name: "Northmarch Industrial Dispatch",
    shortName: "Northmarch Dispatch",
    description:
      "A business and industry journal funded by an industrial publishing trust, focused on manufacturing, energy, trade and employment costs.",
    constituencyLabel: "Business readers, managers and investors",
    regionIds: ["P09", "P11", "P18", "P02"],
    issueIds: ["ISS_TRADE", "ISS_CLIMATE", "ISS_LABOR", "ISS_DEFENSE"],
    leanPartyIds: ["PARTY_NU", "PARTY_CR"],
    leadershipName: "Editor Harlan Vey",
    leadershipTitle: "Editor",
    media: {
      ownership: "Northmarch Industrial Publishing Trust",
      editorialStance: 0.52,
      audienceSize: 410000,
      reachRegionIds: ["P09", "P11", "P18", "P02", "P17", "P05"],
      credibility: 59,
      reportingPriorities: ["ISS_TRADE", "ISS_CLIMATE", "ISS_LABOR", "ISS_DEFENSE"],
      reportsPerTurn: 1,
      editorialsPerTurn: 1,
      licenseStatus: "licensed",
      editorialCapacity: 100,
    },
  },
  {
    canonicalId: "MEDIA_TERENA_PUBLIC_BROADCAST",
    slug: "terena-public-broadcast",
    name: "Terena Public Broadcast",
    shortName: "Public Broadcast",
    description:
      "A charter-funded public broadcaster with national reach, covering public services, regional conditions, the Assembly and the courts.",
    constituencyLabel: "General national audience",
    regionIds: [],
    issueIds: ["ISS_WELFARE", "ISS_HOUSING", "ISS_CLIMATE", "ISS_DEFENSE", "ISS_COURTS"],
    leanPartyIds: [],
    leadershipName: "Director Nalen Corr",
    leadershipTitle: "Director-General",
    media: {
      ownership: "Public charter",
      editorialStance: 0,
      audienceSize: 2650000,
      reachRegionIds: [],
      credibility: 74,
      reportingPriorities: [
        "ISS_WELFARE",
        "ISS_HOUSING",
        "ISS_CLIMATE",
        "ISS_DEFENSE",
        "ISS_LABOR",
      ],
      reportsPerTurn: 1,
      editorialsPerTurn: 1,
      licenseStatus: "public_charter",
      editorialCapacity: 100,
    },
  },
];

const BASE_REGIONS = [
  "FDV",
  "P01",
  "P02",
  "P03",
  "P04",
  "P05",
  "P06",
  "P07",
  "P08",
  "P09",
  "P10",
  "P11",
  "P12",
  "P13",
  "P14",
  "P15",
  "P16",
  "P17",
  "P18",
  "P19",
  "P20",
];

export function civilSocietySlug(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function buildCanonicalPriorities(
  issueIds: readonly string[],
  leanPartyIds: readonly string[]
): CivilSocietyPriority[] {
  const platforms = (platformsData as PlatformPack).parties;
  const salience = issueIds.length > 0 ? Math.round((100 / issueIds.length) * 10) / 10 : 0;
  return issueIds.map((issueId, index) => {
    const values = leanPartyIds
      .map((partyId) => platforms[partyId]?.[issueId])
      .filter((value): value is number => typeof value === "number");
    const direction =
      values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
    return {
      issueId,
      salience: Math.max(10, Math.round((salience - index * 2) * 10) / 10),
      direction: Math.round(direction * 100) / 100,
    };
  });
}

function seededOrganizationId(canonicalId: string): ObjectId {
  return new ObjectId(
    createHash("sha1").update(`terena-civil-society:${canonicalId}`).digest("hex").slice(0, 24)
  );
}

export function canonicalOrganizationSeeds(now = new Date(), turn = 1): CivilSocietyOrganization[] {
  const rows = (organizationsData.organizations as CanonicalOrgRow[]) ?? [];
  const seeds: CivilSocietyOrganization[] = [];
  for (const row of rows) {
    const meta = CATEGORY_BY_CANONICAL[row.id];
    if (!meta) continue;
    const slug = civilSocietySlug(row.name);
    seeds.push({
      _id: seededOrganizationId(row.id),
      canonicalId: row.id,
      slug,
      countryId: "TER",
      name: row.name,
      shortName: meta.shortName,
      category: meta.category,
      description: meta.description,
      constituencyLabel: meta.constituencyLabel,
      regionIds: meta.regionIds.length > 0 ? meta.regionIds : [...BASE_REGIONS],
      issueIds: [...row.issues],
      leanPartyIds: [...row.lean_party_ids],
      priorities: buildCanonicalPriorities(row.issues, row.lean_party_ids),
      status: "active",
      leadership: {
        kind: "npc",
        name: meta.leadershipName,
        title: meta.leadershipTitle,
        sinceTurn: turn,
      },
      treasury: 0,
      capacity: Math.round(35 + row.strength * 45),
      baseConstituents: 0,
      explicitMemberCount: 0,
      linkedUnionSectorTypes: meta.linkedUnionSectorTypes ?? [],
      linkedNativeUnionIds: [],
      linkedSectorTypes: meta.linkedSectorTypes ?? [],
      createdTurn: turn,
      createdAt: now,
      updatedAt: now,
    });
  }
  for (const outlet of MEDIA_OUTLETS) {
    seeds.push({
      _id: seededOrganizationId(outlet.canonicalId),
      canonicalId: outlet.canonicalId,
      slug: outlet.slug,
      countryId: "TER",
      name: outlet.name,
      shortName: outlet.shortName,
      category: "media",
      description: outlet.description,
      constituencyLabel: outlet.constituencyLabel,
      regionIds: outlet.regionIds.length > 0 ? outlet.regionIds : [...BASE_REGIONS],
      issueIds: outlet.issueIds,
      leanPartyIds: outlet.leanPartyIds,
      priorities: buildCanonicalPriorities(outlet.issueIds, outlet.leanPartyIds),
      status: "active",
      leadership: {
        kind: "npc",
        name: outlet.leadershipName,
        title: outlet.leadershipTitle,
        sinceTurn: turn,
      },
      treasury: 0,
      capacity: 60,
      baseConstituents: outlet.media.audienceSize,
      explicitMemberCount: 0,
      linkedUnionSectorTypes: [],
      linkedNativeUnionIds: [],
      linkedSectorTypes: ["media"],
      mediaProfile: { ...outlet.media, reachRegionIds: [...outlet.media.reachRegionIds] },
      createdTurn: turn,
      createdAt: now,
      updatedAt: now,
    });
  }
  return seeds;
}

export function canonicalOrganizationMeta(canonicalId: string) {
  return CATEGORY_BY_CANONICAL[canonicalId] ?? null;
}

export const CANONICAL_ISSUE_IDS = [
  "ISS_LABOR",
  "ISS_WELFARE",
  "ISS_OWNERSHIP",
  "ISS_TRADE",
  "ISS_HOUSING",
  "ISS_CLIMATE",
  "ISS_LIBERTY",
  "ISS_IMMIGRATION",
  "ISS_POLICING",
  "ISS_DECENT",
  "ISS_EXEC",
  "ISS_REFORM",
  "ISS_CONCORD",
  "ISS_VASKARA",
  "ISS_DEFENSE",
  "ISS_COURTS",
] as const;

export const CIVIL_SOCIETY_GROUPS = [
  {
    id: "industrial_workers",
    name: "Industrial workers",
    weight: 0.19,
    issues: ["ISS_LABOR", "ISS_TRADE", "ISS_WELFARE"],
  },
  {
    id: "public_workers",
    name: "Public service workers",
    weight: 0.12,
    issues: ["ISS_WELFARE", "ISS_LABOR", "ISS_COURTS"],
  },
  {
    id: "small_business",
    name: "Small business owners",
    weight: 0.11,
    issues: ["ISS_TRADE", "ISS_WELFARE", "ISS_HOUSING"],
  },
  {
    id: "industry_employers",
    name: "Industrial employers and managers",
    weight: 0.1,
    issues: ["ISS_TRADE", "ISS_CLIMATE", "ISS_LABOR"],
  },
  {
    id: "rural",
    name: "Rural and agricultural communities",
    weight: 0.16,
    issues: ["ISS_TRADE", "ISS_CLIMATE", "ISS_DECENT"],
  },
  {
    id: "urban_professionals",
    name: "Urban professionals",
    weight: 0.14,
    issues: ["ISS_HOUSING", "ISS_REFORM", "ISS_CLIMATE"],
  },
  {
    id: "civic_advocates",
    name: "Civic and rights advocates",
    weight: 0.08,
    issues: ["ISS_LIBERTY", "ISS_COURTS", "ISS_EXEC"],
  },
  {
    id: "veterans",
    name: "Veterans and service families",
    weight: 0.05,
    issues: ["ISS_DEFENSE", "ISS_VASKARA", "ISS_COURTS"],
  },
  {
    id: "retail_service",
    name: "Retail and service workers",
    weight: 0.05,
    issues: ["ISS_WELFARE", "ISS_HOUSING", "ISS_LABOR"],
  },
] as const;
