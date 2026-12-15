/**
 * Terena's twelve ministries follow the canonical presidential cabinet.
 * Stable native seat ids connect appointments and office dashboards.
 */
import type { CabinetPositionDef } from "@/lib/constants/cabinetPositions";
import type { CabinetPositionMechanics } from "@/lib/constants/cabinetMechanicsTypes";
import type { CabinetGroup } from "@/lib/constants/cabinetPositionGroups";

const TER_CABINET_SEATS: (CabinetPositionDef & {
  canonicalOfficeId: string;
  group: CabinetGroup;
})[] = [
  {
    id: "minister_of_foreign_affairs",
    canonicalOfficeId: "OFFICE_MINISTER_FOREIGN",
    name: "Minister of Foreign Affairs",
    order: 0,
    yearEnabled: 1971,
    appointedWithoutConfirmation: true,
    group: "Security & Foreign",
  },
  {
    id: "minister_of_finance",
    canonicalOfficeId: "OFFICE_MINISTER_FINANCE",
    name: "Minister of Finance",
    order: 1,
    yearEnabled: 1971,
    appointedWithoutConfirmation: true,
    group: "Economy",
  },
  {
    id: "minister_of_defence",
    canonicalOfficeId: "OFFICE_MINISTER_DEFENSE",
    name: "Minister of Defense",
    order: 2,
    yearEnabled: 1971,
    appointedWithoutConfirmation: true,
    group: "Security & Foreign",
  },
  {
    id: "minister_of_justice",
    canonicalOfficeId: "OFFICE_MINISTER_JUSTICE",
    name: "Minister of Justice",
    order: 3,
    yearEnabled: 1971,
    appointedWithoutConfirmation: true,
    group: "Security & Foreign",
  },
  {
    id: "minister_of_interior",
    canonicalOfficeId: "OFFICE_MINISTER_INTERIOR",
    name: "Minister of Interior",
    order: 4,
    yearEnabled: 1971,
    appointedWithoutConfirmation: true,
    group: "Domestic",
  },
  {
    id: "minister_of_economy",
    canonicalOfficeId: "OFFICE_MINISTER_ECONOMY",
    name: "Minister of Economy",
    order: 5,
    yearEnabled: 1971,
    appointedWithoutConfirmation: true,
    group: "Economy",
  },
  {
    id: "minister_of_labour",
    canonicalOfficeId: "OFFICE_MINISTER_LABOUR",
    name: "Minister of Labour",
    order: 6,
    yearEnabled: 1971,
    appointedWithoutConfirmation: true,
    group: "Society",
  },
  {
    id: "minister_of_health",
    canonicalOfficeId: "OFFICE_MINISTER_HEALTH",
    name: "Minister of Health",
    order: 7,
    yearEnabled: 1971,
    appointedWithoutConfirmation: true,
    group: "Society",
  },
  {
    id: "minister_of_education",
    canonicalOfficeId: "OFFICE_MINISTER_EDUCATION",
    name: "Minister of Education",
    order: 8,
    yearEnabled: 1971,
    appointedWithoutConfirmation: true,
    group: "Society",
  },
  {
    id: "minister_of_transport",
    canonicalOfficeId: "OFFICE_MINISTER_TRANSPORT",
    name: "Minister of Transport",
    order: 9,
    yearEnabled: 1971,
    appointedWithoutConfirmation: true,
    group: "Domestic",
  },
  {
    id: "minister_of_energy",
    canonicalOfficeId: "OFFICE_MINISTER_ENERGY",
    name: "Minister of Energy",
    order: 10,
    yearEnabled: 1971,
    appointedWithoutConfirmation: true,
    group: "Economy",
  },
  {
    id: "minister_of_agriculture",
    canonicalOfficeId: "OFFICE_MINISTER_AGRICULTURE",
    name: "Minister of Agriculture",
    order: 11,
    yearEnabled: 1971,
    appointedWithoutConfirmation: true,
    group: "Economy",
  },
];

export const TER_CABINET_POSITIONS: CabinetPositionDef[] = TER_CABINET_SEATS.map(
  ({ canonicalOfficeId: _canonicalOfficeId, group: _group, ...position }) => position
);

export const TER_CANONICAL_OFFICE_IDS: Record<string, string> = Object.fromEntries(
  TER_CABINET_SEATS.map((seat) => [seat.id, seat.canonicalOfficeId])
);

export const TER_CABINET_GROUPS: Record<string, CabinetGroup> = Object.fromEntries(
  TER_CABINET_SEATS.map((seat) => [seat.id, seat.group])
);

export const TER_CABINET_MECHANICS: Record<string, CabinetPositionMechanics> = {
  minister_of_foreign_affairs: {
    positionId: "minister_of_foreign_affairs",
    department: "Ministry of Foreign Affairs",
    sealImage: "",
    nationalMetrics: [
      {
        category: "economic",
        metricId: "tradeBalance",
        label: "Trade Balance",
        format: "percent",
        higherIsBetter: true,
      },
    ],
    regionalMetrics: [],
  },
  minister_of_finance: {
    positionId: "minister_of_finance",
    department: "Ministry of Finance",
    sealImage: "",
    nationalMetrics: [
      {
        category: "governance",
        metricId: "budgetBalance",
        label: "Budget Balance",
        format: "percent",
        higherIsBetter: true,
      },
      {
        category: "economic",
        metricId: "gdpGrowth",
        source: "budget",
        label: "GDP Growth",
        format: "percent",
        higherIsBetter: true,
      },
      {
        category: "economic",
        metricId: "inflationRate",
        source: "budget",
        label: "Inflation",
        format: "percent",
        higherIsBetter: false,
      },
      {
        category: "economic",
        metricId: "interestRate",
        source: "centralBank",
        label: "Policy Rate",
        format: "percent",
        higherIsBetter: false,
      },
    ],
    regionalMetrics: [],
  },
  minister_of_defence: {
    positionId: "minister_of_defence",
    department: "Ministry of Defense",
    sealImage: "",
    nationalMetrics: [
      {
        category: "publicSafety",
        metricId: "publicSafetyConfidence",
        label: "Public Safety Confidence",
        format: "percent",
        higherIsBetter: true,
      },
      {
        category: "publicSafety",
        metricId: "violentCrimeRate",
        label: "Violent Crime Rate",
        format: "number",
        higherIsBetter: false,
      },
    ],
    regionalMetrics: [],
  },
  minister_of_justice: {
    positionId: "minister_of_justice",
    department: "Ministry of Justice",
    sealImage: "",
    nationalMetrics: [
      {
        category: "governance",
        metricId: "corruptionIndex",
        label: "Corruption Index",
        format: "index",
        higherIsBetter: false,
      },
      {
        category: "publicSafety",
        metricId: "recidivismRate",
        label: "Recidivism Rate",
        format: "percent",
        higherIsBetter: false,
      },
    ],
    regionalMetrics: [],
  },
  minister_of_interior: {
    positionId: "minister_of_interior",
    department: "Ministry of Interior",
    sealImage: "",
    nationalMetrics: [
      {
        category: "publicSafety",
        metricId: "crimeRate",
        label: "Crime Rate",
        format: "number",
        higherIsBetter: false,
      },
      {
        category: "publicSafety",
        metricId: "publicSafetyConfidence",
        label: "Public Safety Confidence",
        format: "percent",
        higherIsBetter: true,
      },
    ],
    regionalMetrics: [],
  },
  minister_of_economy: {
    positionId: "minister_of_economy",
    department: "Ministry of Economy",
    sealImage: "",
    nationalMetrics: [
      {
        category: "economic",
        metricId: "smallBusinessFormation",
        label: "Small Business Formation",
        format: "percent",
        higherIsBetter: true,
      },
      {
        category: "economic",
        metricId: "tradeBalance",
        label: "Trade Balance",
        format: "percent",
        higherIsBetter: true,
      },
    ],
    regionalMetrics: [],
  },
  minister_of_labour: {
    positionId: "minister_of_labour",
    department: "Ministry of Labour",
    sealImage: "",
    nationalMetrics: [
      {
        category: "economic",
        metricId: "unemploymentRate",
        label: "Unemployment Rate",
        format: "percent",
        higherIsBetter: false,
      },
      {
        category: "economic",
        metricId: "laborParticipation",
        label: "Labour Participation",
        format: "percent",
        higherIsBetter: true,
      },
    ],
    regionalMetrics: [],
  },
  minister_of_health: {
    positionId: "minister_of_health",
    department: "Ministry of Health",
    sealImage: "",
    nationalMetrics: [
      {
        category: "healthcare",
        metricId: "lifeExpectancy",
        label: "Life Expectancy",
        format: "number",
        higherIsBetter: true,
      },
      {
        category: "healthcare",
        metricId: "preventableMortality",
        label: "Preventable Mortality",
        format: "number",
        higherIsBetter: false,
      },
    ],
    regionalMetrics: [],
  },
  minister_of_education: {
    positionId: "minister_of_education",
    department: "Ministry of Education",
    sealImage: "",
    nationalMetrics: [
      {
        category: "education",
        metricId: "literacyRate",
        label: "Literacy Rate",
        format: "percent",
        higherIsBetter: true,
      },
      {
        category: "education",
        metricId: "testPerformance",
        label: "Test Performance",
        format: "index",
        higherIsBetter: true,
      },
    ],
    regionalMetrics: [],
  },
  minister_of_transport: {
    positionId: "minister_of_transport",
    department: "Ministry of Transport",
    sealImage: "",
    nationalMetrics: [
      {
        category: "infrastructure",
        metricId: "roadCondition",
        label: "Road Condition",
        format: "index",
        higherIsBetter: true,
      },
    ],
    regionalMetrics: [],
  },
  minister_of_energy: {
    positionId: "minister_of_energy",
    department: "Ministry of Energy",
    sealImage: "",
    nationalMetrics: [
      {
        category: "infrastructure",
        metricId: "powerGridReliability",
        label: "Power Grid Reliability",
        format: "index",
        higherIsBetter: true,
      },
    ],
    regionalMetrics: [],
  },
  minister_of_agriculture: {
    positionId: "minister_of_agriculture",
    department: "Ministry of Agriculture",
    sealImage: "",
    nationalMetrics: [
      {
        category: "social",
        metricId: "foodInsecurity",
        label: "Food Insecurity",
        format: "percent",
        higherIsBetter: false,
      },
      {
        category: "economic",
        metricId: "povertyRate",
        label: "Poverty Rate",
        format: "percent",
        higherIsBetter: false,
      },
    ],
    regionalMetrics: [],
  },
};
