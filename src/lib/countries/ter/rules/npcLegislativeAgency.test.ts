import { describe, expect, it } from "vitest";
import { selectTerenaMinorSponsorshipParty } from "./npcLegislativeAgency";

const base = {
  seatsByParty: { "1": 180, "2": 120, "3": 40, "4": 30, independent: 5 },
  eligibleSponsorParties: new Set(["1", "2", "3", "4", "independent"]),
  governingPartyId: "1",
  oppositionPartyId: "2",
};

describe("selectTerenaMinorSponsorshipParty", () => {
  it("excludes the governing party, largest opposition, non-party ids and parties without an NPP sponsor", () => {
    expect(
      selectTerenaMinorSponsorshipParty({
        ...base,
        eligibleSponsorParties: new Set(["1", "2", "4", "independent"]),
        currentTurn: 1,
      })
    ).toBe("4");
  });

  it("rotates deterministically across eligible minor parties by turn", () => {
    expect(selectTerenaMinorSponsorshipParty({ ...base, currentTurn: 1 })).toBe("3");
    expect(selectTerenaMinorSponsorshipParty({ ...base, currentTurn: 2 })).toBe("4");
    expect(selectTerenaMinorSponsorshipParty({ ...base, currentTurn: 3 })).toBe("3");
    expect(selectTerenaMinorSponsorshipParty({ ...base, currentTurn: 1 })).toBe("3");
  });

  it("returns null when no minor party has a seated NPP sponsor", () => {
    expect(
      selectTerenaMinorSponsorshipParty({
        ...base,
        eligibleSponsorParties: new Set(["1", "2"]),
        currentTurn: 1,
      })
    ).toBeNull();
  });

  it("ignores parties with no seats and rejects an invalid turn", () => {
    expect(
      selectTerenaMinorSponsorshipParty({
        seatsByParty: { "3": 0, "4": 12 },
        eligibleSponsorParties: new Set(["3", "4"]),
        governingPartyId: null,
        oppositionPartyId: null,
        currentTurn: 2,
      })
    ).toBe("4");
    expect(selectTerenaMinorSponsorshipParty({ ...base, currentTurn: 0 })).toBeNull();
  });
});
