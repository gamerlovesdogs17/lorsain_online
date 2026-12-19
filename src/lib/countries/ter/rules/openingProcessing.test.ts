import { describe, expect, it } from "vitest";
import { openingProcessingGaps, type OpeningProcessingFacts } from "./openingProcessing";

const opening: OpeningProcessingFacts = {
  database: "lorsain-2-dev-terena-processing-test",
  expectedTurn: 1,
  turn: 1,
  initialized: true,
  preset: "2028-default",
  countries: ["TER"],
  players: 0,
  autonomyOff: true,
  turnoverOff: true,
  privateBankingOff: true,
  appropriationsOn: true,
  openingSupply: true,
  fundedProduction: true,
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
  pendingInstitutionalWork: 0,
  expectedPresidentialElection: 0,
  integrityEveryTurn: true,
  previousTurnQualified: true,
  conservedHouseholds: true,
};

describe("bounded native opening host", () => {
  it("extends only the funded reviewed fiscal lifecycle through the first presidential contest", () => {
    const continuationFacts = {
      openingAllocation: 369_900_000_000,
      allocationApplied: true,
      treasuryCash: 50_000_000_000,
      backgroundCash: 3_236_100_000_000,
      dealerCash: 369_900_000_000,
      overdueInstruments: 0,
      regionalOrganizations: 126,
      approvedNativeBill: true,
      priorCashRequired: false,
      priorCashReceipts: 0,
    };
    const current = {
      ...opening,
      fiscalContinuation: continuationFacts,
      turn: 25,
      expectedTurn: 25,
    };
    expect(openingProcessingGaps(current)).toEqual([]);
    expect(openingProcessingGaps({ ...current, turn: 48, expectedTurn: 48 })).toEqual([]);
    expect(openingProcessingGaps({ ...current, turn: 96, expectedTurn: 96 })).toEqual([]);
    expect(
      openingProcessingGaps({ ...current, turn: 97, expectedTurn: 97 }).length
    ).toBeGreaterThan(0);
    expect(
      openingProcessingGaps({
        ...current,
        expectedPresidentialElection: 1,
        pendingInstitutionalWork: 0,
      })
    ).toEqual([]);
    expect(
      openingProcessingGaps({ ...current, expectedPresidentialElection: 2 }).length
    ).toBeGreaterThan(0);
    expect(
      openingProcessingGaps({
        ...current,
        fiscalContinuation: { ...continuationFacts, overdueInstruments: 1 },
      }).length
    ).toBeGreaterThan(0);
    expect(openingProcessingGaps({ ...current, autonomyOff: false }).length).toBeGreaterThan(0);
    expect(
      openingProcessingGaps({ ...current, pendingInstitutionalWork: 1 }).length
    ).toBeGreaterThan(0);
  });
  it("requires all concrete opening contracts while keeping optional autonomy closed", () => {
    expect(openingProcessingGaps(opening)).toEqual([]);
    expect(
      openingProcessingGaps({ ...opening, openingSupply: false, enactedCashSupply: true })
    ).toEqual([]);
    expect(
      openingProcessingGaps({
        ...opening,
        openingSupply: false,
        enactedCashSupply: true,
        turn: 13,
        expectedTurn: 13,
      })
    ).not.toEqual([]);
    expect(openingProcessingGaps({ ...opening, expectedTurn: 12, turn: 12 })).toEqual([]);
    expect(
      openingProcessingGaps({ ...opening, expectedTurn: 2, turn: 2, population: 72_008_565 })
    ).toEqual([]);
  });
  it.each([
    { database: "lorsain-2-dev-terena-opening-20261216-b1" },
    { database: "lorsain-2-vacant-rc-20261214" },
    { expectedTurn: 2 },
    { expectedTurn: 13, turn: 13 },
    { initialized: false },
    { countries: ["TER", "US"] },
    { players: 1 },
    { autonomyOff: false },
    { turnoverOff: false },
    { privateBankingOff: false },
    { conservedHouseholds: false },
    { integrityEveryTurn: false },
    { expectedTurn: 2, turn: 2, previousTurnQualified: false },
    { population: 0 },
    { appropriationsOn: false },
    { openingSupply: false },
    { fundedProduction: false },
    { monetary: false },
    { resources: 20 },
    { energy: 0 },
    { transport: 0 },
    { president: false },
    { speaker: false },
    { ministries: 11 },
    { assembly: 419 },
    { pendingInstitutionalWork: 1 },
  ])("refuses an unqualified opening: %j", (patch) => {
    expect(openingProcessingGaps({ ...opening, ...patch }).length).toBeGreaterThan(0);
  });
});
