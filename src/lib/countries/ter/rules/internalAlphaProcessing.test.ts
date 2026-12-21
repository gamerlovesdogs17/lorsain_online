import { describe, expect, it } from "vitest";
import {
  internalAlphaProcessingGaps,
  type InternalAlphaProcessingFacts,
} from "./internalAlphaProcessing";
import {
  buildTerenaProvincialAssemblies,
  terenaProvincialAssemblyOutcome,
  terenaProvincialOfficerAssignments,
} from "./provincialAssemblies";

const alpha: InternalAlphaProcessingFacts = {
  database: "lorsain-2-dev-terena-processing-internal-alpha-test",
  expectedTurn: 50,
  turn: 50,
  initialized: true,
  preset: "2028-default",
  countries: ["TER"],
  autonomyOff: true,
  turnoverOff: true,
  privateBankingOff: true,
  appropriationsOn: true,
  conservedHouseholds: true,
  regions: 21,
  population: 72_000_000,
  ministries: 12,
  assembly: 420,
  president: true,
  speaker: true,
  companies: 9,
  monetary: true,
  resources: 21,
  energy: 9,
  transport: 3,
  integrityEveryTurn: true,
};

describe("Internal Alpha processing qualification", () => {
  it("permits ordinary isolated player turns while keeping native closure and exact target checks", () => {
    expect(internalAlphaProcessingGaps(alpha)).toEqual([]);
    expect(
      internalAlphaProcessingGaps({
        ...alpha,
        database: "lorsain-2-dev-terena-processing-alpha-g8",
      })
    ).not.toEqual([]);
    expect(internalAlphaProcessingGaps({ ...alpha, turn: 51 })).not.toEqual([]);
    expect(internalAlphaProcessingGaps({ ...alpha, autonomyOff: false })).not.toEqual([]);
    expect(internalAlphaProcessingGaps({ ...alpha, assembly: 419 })).not.toEqual([]);
    expect(internalAlphaProcessingGaps({ ...alpha, companies: 10 })).toEqual([]);
    expect(internalAlphaProcessingGaps({ ...alpha, companies: 8 })).not.toEqual([]);
  });
});

describe("provincial assemblies and party officers", () => {
  it("builds weighted assemblies from existing provincial organizations and resident members", () => {
    const provinces = ["P01", "P02"];
    const organizations = [
      { _id: "TER:P01:1", stateId: "P01", partyId: "1", organizationUnits: 20 },
      { _id: "TER:P01:2", stateId: "P01", partyId: "2", organizationUnits: 10 },
      { _id: "TER:P02:1", stateId: "P02", partyId: "1", organizationUnits: 25 },
      { _id: "TER:P02:2", stateId: "P02", partyId: "2", organizationUnits: 25 },
    ];
    const npps = [
      { id: "000000000000000000000001", party: "1", homeState: "P01" },
      { id: "000000000000000000000002", party: "2", homeState: "P01" },
      { id: "000000000000000000000003", party: "1", homeState: "P02" },
    ];
    const assemblies = buildTerenaProvincialAssemblies({
      provinceIds: provinces,
      organizations,
      npps,
    });
    expect(assemblies[0]).toMatchObject({ provinceId: "P01", seats: 2, quorum: 2 });
    expect(assemblies[1]).toMatchObject({ provinceId: "P02", seats: 1, quorum: 1 });
    expect(assemblies[1]?.delegates[1]).toMatchObject({ partyId: "2", identity: null });
    const first = assemblies[0]!;
    const ballots = first.delegates.map((row) => ({
      provinceId: "P01",
      organizationId: row.organizationId,
      identity: row.identity!,
      partyId: row.partyId,
      weight: row.weight,
      vote: (row.partyId === "1" ? "for" : "against") as "for" | "against",
      castTurn: 10,
    }));
    expect(terenaProvincialAssemblyOutcome(first, ballots, "P01")).toMatchObject({
      quorumMet: true,
      yesWeight: 20,
      noWeight: 10,
      approved: true,
    });
    const assignments = terenaProvincialOfficerAssignments({
      organizations: organizations.map((row) => ({ ...row, chairId: null, viceChairId: null })),
      npps,
    });
    expect(assignments.find((row) => row.organizationId === "TER:P01:2")?.chairId).toBe(
      "000000000000000000000002"
    );
    expect(assignments.find((row) => row.organizationId === "TER:P02:2")).toBeUndefined();
  });
});
