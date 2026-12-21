import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import geography from "../data/terena_geography.json";
import { fileTerenaAssemblyNpcCandidates } from "./assemblyFiling";

describe("Terena Assembly NPC filing", () => {
  it("does not file sitting Assembly members in a by-election", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    const district = geography.constituencies.find((row) => row.id === "C002")!;
    const electionId = new ObjectId();
    const election = {
      _id: electionId,
      countryId: "TER",
      electionType: "special_terAssembly",
      state: "C002",
      status: "active",
      startTurn: 1,
      primaryEndTurn: 10,
      totalSeats: 1,
    };
    memory.seed("elections", [election]);
    const sitting = new ObjectId();
    const residents = ["1", "2", "3", "1"].map((party, index) => ({
      _id: new ObjectId(),
      countryId: "TER",
      name: `Eligible resident ${index + 1}`,
      party,
      homeState: district.plurality_province_id,
      retiredAt: null,
    }));
    memory.seed("npps", [
      {
        _id: sitting,
        countryId: "TER",
        name: "Sitting member elsewhere",
        party: "1",
        homeState: district.plurality_province_id,
        retiredAt: null,
      },
      ...residents,
    ]);
    memory.seed("electedOfficials", [
      {
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "terAssembly",
        nppId: sitting,
        constituencyId: "C048",
        seatsHeld: 1,
      },
    ]);
    const filed = await fileTerenaAssemblyNpcCandidates(db, {
      now: new Date("2028-01-01T00:00:00Z"),
      currentTurn: 2,
      elections: [election],
    });
    expect(filed).toBe(2);
    const candidates = await db.collection("electionCandidates").find({ electionId }).toArray();
    expect(candidates).toHaveLength(2);
    expect(candidates.some((row) => row.nppId?.equals(sitting))).toBe(false);
    expect(new Set(candidates.map((row) => row.party)).size).toBe(2);
  });
});
