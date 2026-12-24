import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { TERENA_ASSEMBLY_DISTRICTS } from "@/lib/countries/ter/elections/assemblyFiling";
import { processNpcAssemblySlates } from "./npcSlateHost";

const NOW = new Date("2028-06-01T12:00:00Z");

function fixture(options: { special?: boolean } = {}) {
  const { db, memory } = createTransactionalMemoryDb();
  const district = TERENA_ASSEMBLY_DISTRICTS[1]!;
  const electionId = new ObjectId();
  const chair = new ObjectId();
  const incumbent = new ObjectId();
  const challenger = new ObjectId();
  const playerChair = new ObjectId();
  const playerPartyChairNpp = new ObjectId();
  const sittingElsewhere = new ObjectId();
  memory.seed("gameState", [
    { _id: "current", preset: "2028-default", startingYear: 2028, currentTurn: 2 },
  ]);
  memory.seed("elections", [
    {
      _id: electionId,
      countryId: "TER",
      electionType: options.special ? "special_terAssembly" : "terAssembly",
      state: district.id,
      status: "active",
      startTurn: 1,
      primaryEndTurn: 10,
      totalSeats: options.special ? 1 : district.seats,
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
      regimeStatus: "approved",
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      sequentialId: 2,
      name: "Party Two",
      chairId: playerChair,
      chairNppId: playerPartyChairNpp,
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
      personality: { loyalty: 70, stubbornness: 30 },
    },
    {
      _id: incumbent,
      countryId: "TER",
      name: "Sitting Member",
      party: "1",
      homeState: district.plurality_province_id,
      retiredAt: null,
      personality: { loyalty: 70, stubbornness: 30, ambition: 70 },
      politicalInfluence: 50,
    },
    {
      _id: challenger,
      countryId: "TER",
      name: "Challenger",
      party: "1",
      homeState: district.plurality_province_id,
      retiredAt: null,
      personality: { loyalty: 65, stubbornness: 35, ambition: 60 },
      politicalInfluence: 20,
    },
    {
      _id: playerPartyChairNpp,
      countryId: "TER",
      name: "Other Chair",
      party: "2",
      homeState: district.plurality_province_id,
      retiredAt: null,
      personality: { loyalty: 70, stubbornness: 30 },
    },
    {
      _id: sittingElsewhere,
      countryId: "TER",
      name: "Sitting Elsewhere",
      party: "1",
      homeState: district.plurality_province_id,
      retiredAt: null,
      personality: { loyalty: 70, stubbornness: 30, ambition: 90 },
      politicalInfluence: 90,
    },
  ]);
  memory.seed("electedOfficials", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      nppId: incumbent,
      constituencyId: district.id,
      seatsHeld: 1,
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      nppId: sittingElsewhere,
      constituencyId: TERENA_ASSEMBLY_DISTRICTS[2]!.id,
      seatsHeld: 1,
    },
  ]);
  return { db, memory, electionId, chair, incumbent, challenger, sittingElsewhere, district };
}

describe("NPC Assembly slate host", () => {
  it("files a lawful chair slate through the native filing command and stays idempotent", async () => {
    const f = fixture();
    const first = await processNpcAssemblySlates(f.db, {
      now: NOW,
      currentTurn: 2,
      maxSlates: 5,
      maxFilings: 5,
    });
    expect(first.electionsConsidered).toBe(1);
    expect(first.slatesCreated).toBe(1);
    expect(first.candidatesFiled).toBe(2);
    const candidates = await f.db
      .collection("electionCandidates")
      .find({ electionId: f.electionId, status: "active" })
      .toArray();
    expect(candidates).toHaveLength(2);
    expect(candidates.every((row) => row.party === "1" && row.isNPP === true)).toBe(true);
    expect(candidates.some((row) => String(row.nppId) === f.incumbent.toHexString())).toBe(true);
    expect(candidates.some((row) => String(row.nppId) === f.challenger.toHexString())).toBe(true);
    const slates = await f.db
      .collection("recruitmentSlates")
      .find({ electionId: f.electionId })
      .toArray();
    expect(slates).toHaveLength(1);
    expect(slates[0]?.partyId).toBe("1");
    expect(slates[0]?.priority).toBe("defend");
    const slateRows = await f.db
      .collection("slateCandidates")
      .find({ slateId: slates[0]?._id })
      .toArray();
    expect(slateRows).toHaveLength(2);
    expect(slateRows.every((row) => row.status === "filed" && row.autoFilled === true)).toBe(true);

    const second = await processNpcAssemblySlates(f.db, {
      now: NOW,
      currentTurn: 3,
      maxSlates: 5,
      maxFilings: 5,
    });
    expect(second.candidatesFiled).toBe(0);
    expect(second.slatesCreated).toBe(0);
    expect(
      await f.db.collection("electionCandidates").countDocuments({ electionId: f.electionId })
    ).toBe(2);
  });

  it("does not slate a sitting member in a by-election and ignores a player-chaired party", async () => {
    const f = fixture({ special: true });
    const result = await processNpcAssemblySlates(f.db, {
      now: NOW,
      currentTurn: 2,
      maxSlates: 5,
      maxFilings: 5,
    });
    expect(result.candidatesFiled).toBe(1);
    const candidates = await f.db
      .collection("electionCandidates")
      .find({ electionId: f.electionId, status: "active" })
      .toArray();
    expect(candidates).toHaveLength(1);
    expect(String(candidates[0]?.nppId)).not.toBe(f.sittingElsewhere.toHexString());
    expect(candidates[0]?.party).toBe("1");
  });

  it("does nothing after the filing deadline or for a human-chaired party", async () => {
    const f = fixture();
    await f.db
      .collection("politicalParties")
      .updateOne({ sequentialId: 1 }, { $set: { chairId: new ObjectId() } });
    const result = await processNpcAssemblySlates(f.db, {
      now: NOW,
      currentTurn: 2,
      maxSlates: 5,
      maxFilings: 5,
    });
    expect(result.candidatesFiled).toBe(0);

    const closed = fixture();
    const closedResult = await processNpcAssemblySlates(closed.db, {
      now: NOW,
      currentTurn: 10,
      maxSlates: 5,
      maxFilings: 5,
    });
    expect(closedResult.electionsConsidered).toBe(0);
    expect(closedResult.candidatesFiled).toBe(0);
  });

  it("does not act for a party with a human vice-chair", async () => {
    const f = fixture();
    await f.db
      .collection("politicalParties")
      .updateOne({ sequentialId: 1 }, { $set: { viceChairId: new ObjectId() } });
    const result = await processNpcAssemblySlates(f.db, {
      now: NOW,
      currentTurn: 2,
      maxSlates: 5,
      maxFilings: 5,
    });
    expect(result.candidatesFiled).toBe(0);
    expect(result.slatesCreated).toBe(0);
  });

  it("tops up an NPC-created partial slate on a later turn", async () => {
    const f = fixture();
    const first = await processNpcAssemblySlates(f.db, {
      now: NOW,
      currentTurn: 2,
      maxSlates: 5,
      maxFilings: 1,
    });
    expect(first.candidatesFiled).toBe(1);
    expect(first.slatesCreated).toBe(1);
    const second = await processNpcAssemblySlates(f.db, {
      now: NOW,
      currentTurn: 3,
      maxSlates: 5,
      maxFilings: 5,
    });
    expect(second.candidatesFiled).toBe(1);
    expect(second.slatesCreated).toBe(0);
    expect(
      await f.db.collection("electionCandidates").countDocuments({ electionId: f.electionId })
    ).toBe(2);
    expect(
      await f.db.collection("slateCandidates").countDocuments({ electionId: f.electionId })
    ).toBe(2);
  });
});
