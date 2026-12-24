import { ObjectId } from "mongodb";
import { describe, expect, it, vi } from "vitest";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { TERENA_ASSEMBLY_DISTRICTS } from "@/lib/countries/ter/elections/assemblyFiling";
import { TER_ELECTIONS } from "./elections";

vi.mock("@/lib/news", () => ({
  createSystemNewsPost: vi.fn().mockResolvedValue(undefined),
}));

const NOW = new Date("2028-06-01T12:00:00Z");

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  const district = TERENA_ASSEMBLY_DISTRICTS[1]!;
  const electionId = new ObjectId();
  const chair = new ObjectId();
  const member = new ObjectId();
  const vacantPartyChair = new ObjectId();
  memory.seed("gameState", [
    {
      _id: "current",
      preset: "2028-default",
      startingYear: 2028,
      currentTurn: 2,
      resetWorldId: "world-test",
      worldEpochId: "epoch-test",
    },
  ]);
  memory.seed("countryGameStates", [{ _id: "TER", countryId: "TER" }]);
  memory.seed("elections", [
    {
      _id: electionId,
      countryId: "TER",
      electionType: "terAssembly",
      state: district.id,
      status: "active",
      startTurn: 1,
      primaryEndTurn: 10,
      totalSeats: district.seats,
    },
  ]);
  memory.seed("politicalParties", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      sequentialId: 1,
      name: "Party One",
      chairId: null,
      chairNppId: chair,
      viceChairId: null,
      isDefunct: false,
      regimeStatus: "approved",
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      sequentialId: 2,
      name: "Vacant Party",
      chairId: null,
      chairNppId: null,
      viceChairId: null,
      isDefunct: false,
      regimeStatus: "approved",
    },
  ]);
  memory.seed("npps", [
    {
      _id: chair,
      countryId: "TER",
      name: "Party Chair",
      party: "1",
      homeState: district.plurality_province_id,
      retiredAt: null,
      personality: { loyalty: 70, stubbornness: 30, ambition: 60 },
      politicalInfluence: 40,
      favorability: 55,
      currentOffice: null,
    },
    {
      _id: member,
      countryId: "TER",
      name: "Recruit",
      party: "1",
      homeState: district.plurality_province_id,
      retiredAt: null,
      personality: { loyalty: 65, stubbornness: 35, ambition: 70 },
      politicalInfluence: 50,
      favorability: 60,
      currentOffice: null,
    },
    {
      _id: vacantPartyChair,
      countryId: "TER",
      name: "Vacant Party Leader",
      party: "2",
      homeState: "P01",
      retiredAt: null,
      personality: { loyalty: 60, stubbornness: 40, ambition: 65 },
      politicalInfluence: 35,
      favorability: 55,
      currentOffice: "terAssembly",
    },
  ]);
  memory.seed("electedOfficials", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      nppId: vacantPartyChair,
      characterId: null,
      isNPP: true,
      party: "2",
      state: "P01",
      constituencyId: TERENA_ASSEMBLY_DISTRICTS[0]!.id,
      seatsHeld: 1,
      characterName: "Vacant Party Leader",
    },
  ]);
  return { db, memory, electionId, chair, member, vacantPartyChair };
}

describe("Terena NPC parity wiring", () => {
  it("runs party organization, slates and provincial leadership in the wired family", async () => {
    const f = fixture();
    const family = (TER_ELECTIONS.electionPhases ?? []).find(
      (row) => row.name === "terenaNpcParity"
    );
    expect(family?.transactional).toBe(true);
    const result = (await family!.fn(NOW, 2, f.db)) as Record<string, Record<string, number>>;
    expect(result.organization?.partyChairsFilled).toBe(1);
    expect(result.slates?.candidatesFiled).toBeGreaterThan(0);
    expect(result.provincial).toMatchObject({ provincesConsidered: expect.any(Number) });
    const partyTwo = await f.db.collection("politicalParties").findOne({ sequentialId: 2 });
    expect(String(partyTwo?.chairNppId)).toBe(f.vacantPartyChair.toHexString());
    const candidates = await f.db
      .collection("electionCandidates")
      .find({ electionId: f.electionId, status: "active" })
      .toArray();
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((row) => row.isNPP === true && row.party === "1")).toBe(true);

    const second = (await family!.fn(NOW, 3, f.db)) as Record<string, Record<string, number>>;
    expect(second.organization?.partyChairsFilled).toBe(0);
    expect(second.slates?.candidatesFiled).toBe(0);
    expect(
      await f.db.collection("electionCandidates").countDocuments({ electionId: f.electionId })
    ).toBe(candidates.length);
  });
});
