import { describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import type { Db } from "mongodb";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import type { NPP } from "@/lib/db/types/npp";
import type { NPPContext } from "@/lib/turn/npp/context";
import type { LegislationType } from "@/lib/db/types/legislation";

const proposeMock = vi.hoisted(() => vi.fn(async () => ({ ok: true, billId: "bill-1" })));
const seatsMock = vi.hoisted(() => vi.fn(async () => ({ "1": 180, "2": 120, "3": 40, "4": 30 })));

vi.mock("@/lib/nppAutonomy/proposeNppNationalBill", () => ({
  proposeNppNationalBill: proposeMock,
}));
vi.mock("@/lib/turn/parliamentaryGovernment", () => ({
  tallySeatsByParty: seatsMock,
}));
vi.mock("@/lib/countryAccess", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/countryAccess")>()),
  isCountryEnabledForPlayers: vi.fn(async () => true),
}));
vi.mock("@/lib/government/legislationFreeze", () => ({
  isLegislationFrozen: vi.fn(async () => false),
}));
vi.mock("@/lib/era/context", () => ({
  getEraContext: vi.fn(async () => ({ year: 2028 })),
}));
vi.mock("@/lib/politicalLegislation/conditionsSignal", () => ({
  loadPoliticalConditionsDomains: vi.fn(async () => null),
}));
vi.mock("@/lib/nppAutonomy/selectNppBill", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/nppAutonomy/selectNppBill")>();
  return {
    ...actual,
    selectNppBill: vi.fn((candidates: LegislationType[]) => {
      const legType = candidates[0];
      const option = legType?.policyOptions?.[0];
      return legType && option ? { legType, option } : null;
    }),
  };
});

import { processNppBillSponsorship } from "@/lib/turn/npp/billSponsorship";

function makeNpp(sequentialId: number, party: string): NPP {
  return {
    _id: new ObjectId(),
    name: `NPP ${party}`,
    party,
    homeState: "P01",
    politicalInfluence: 50,
    favorability: 50,
    policies: { economic: 2, social: 1 },
    currentOffice: null,
    personality: { loyalty: 50, ambition: 50, stubbornness: 50 },
    sequentialId,
    retiredAt: null,
    generatedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  } as NPP;
}

function makeOfficial(npp: NPP): ElectedOfficial {
  return {
    _id: new ObjectId(),
    countryId: "TER" as never,
    officeType: "terAssembly" as never,
    party: npp.party,
    characterId: null,
    isNPP: true,
    nppId: npp._id,
    seatsHeld: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as ElectedOfficial;
}

describe("Terena minor-party sponsorship wiring", () => {
  it("gives one bounded slot to a rotated minor party with a seated NPP sponsor", async () => {
    const npps = [makeNpp(1, "1"), makeNpp(2, "2"), makeNpp(3, "3"), makeNpp(4, "4")];
    const officials = npps.map(makeOfficial);
    const nppMap = new Map(npps.map((npp) => [npp._id.toString(), npp]));
    const legType = {
      _id: "ter.test.policy",
      name: "Test policy",
      policyDomain: "fiscal",
      subCategory: "test",
      countryScope: "ter",
      policyOptions: [
        {
          id: "l0",
          name: "Baseline",
          stance: "center",
          effectDirection: 1,
          economic: 0,
          social: 0,
        },
        { id: "l1", name: "Expand", stance: "left", effectDirection: 1, economic: -1, social: 1 },
      ],
    } as unknown as LegislationType;

    const db = {
      collection: (name: string) => {
        if (name === "gameState") {
          return {
            findOne: async () => ({
              currentTurn: 100,
              currentYear: 2028,
              startingYear: 2028,
              preset: "2028-default",
              terenaPoliticalAutonomyEnabled: true,
            }),
          };
        }
        if (name === "legislationTypes") {
          return { find: () => ({ toArray: async () => [legType] }) };
        }
        if (name === "electedOfficials") {
          return {
            find: () => ({
              toArray: async () => officials,
            }),
          };
        }
        if (name === "npps") {
          return {
            findOne: async (filter: { _id: ObjectId }) =>
              npps.find((npp) => npp._id.equals(filter._id)) ?? null,
            find: () => ({ toArray: async () => npps }),
          };
        }
        if (name === "bills") {
          return {
            countDocuments: async () => 0,
            findOne: async () => null,
            find: () => ({ toArray: async () => [] }),
            insertOne: async () => ({ insertedId: new ObjectId() }),
          };
        }
        if (name === "gameConfig") {
          return {
            findOne: async () => ({
              commandEconomyEnabled: false,
              mediaRegulationEnabled: false,
              marketSystemMode: "plants",
              nppAutonomyEnabled: false,
              nppAutonomyByCountry: {},
            }),
          };
        }
        if (name === "states") {
          return { find: () => ({ toArray: async () => [] }) };
        }
        return {
          findOne: async () => null,
          find: () => ({ toArray: async () => [] }),
          countDocuments: async () => 0,
          insertOne: async () => ({ insertedId: new ObjectId() }),
        };
      },
    } as unknown as Db;

    const ctx: NPPContext = {
      db,
      now: new Date(),
      allNPPs: npps,
      nppMap,
      openPrimaries: [],
      nppCandidacies: new Set(),
      candidatesByElection: new Map(),
      nppOfficials: officials,
      officialsByNPP: new Map(),
      activeBills: [],
      billWhips: new Map(),
      activeStateBills: [],
      stateBillWhips: new Map(),
      statePartyOrgs: new Map(),
      partyByCompositeKey: new Map(),
      partyCountries: new Map(),
      nppElectionEligiblePartyKeys: new Set(),
      legislationTypeMap: new Map(),
      stateDemographicsMap: new Map(),
      statesById: new Map(),
      currentTurn: 100,
    };

    proposeMock.mockClear();
    seatsMock.mockClear();
    const proposed = await processNppBillSponsorship(ctx);
    const sponsorParties = (proposeMock.mock.calls as unknown[][]).map(
      (call) => (call[2] as NPP | undefined)?.party
    );
    expect(sponsorParties).toContain("1");
    expect(sponsorParties).toContain("2");
    expect(sponsorParties).toContain("4");
    expect(sponsorParties).not.toContain("3");
    expect(proposed).toBe(sponsorParties.length);
  });
});
