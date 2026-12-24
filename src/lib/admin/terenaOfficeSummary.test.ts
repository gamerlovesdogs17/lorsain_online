import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { readTerenaOfficeSummary } from "./terenaOfficeSummary";

describe("readTerenaOfficeSummary", () => {
  it("counts independent Assembly seats as filled", async () => {
    const db = createInMemoryDb();
    db.seed("gameState", [
      { _id: "current", preset: "2028-default", currentTurn: 3, isActive: false },
    ]);
    db.seed("states", [{ _id: "P01", countryId: "TER", name: "Northmark", houseDistricts: 2 }]);
    db.seed("politicalParties", [
      {
        _id: new ObjectId(),
        countryId: "TER",
        sequentialId: 1,
        name: "Labour Party",
        canonicalPartyId: "PARTY_LAB",
      },
    ]);
    db.seed("electedOfficials", [
      {
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "terAssembly",
        state: "P01",
        constituencyId: "C001",
        characterName: "Party Member",
        isNPP: true,
        nppId: new ObjectId(),
        party: "1",
        seatsHeld: 1,
      },
      {
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "terAssembly",
        state: "P01",
        constituencyId: "C001",
        characterName: "Independent Member",
        isNPP: true,
        nppId: new ObjectId(),
        party: "independent",
        seatsHeld: 1,
      },
    ]);
    const summary = await readTerenaOfficeSummary(db as never, 3);
    expect(summary.assembly.seatsFilled).toBe(2);
  });
});
