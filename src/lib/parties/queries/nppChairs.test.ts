import { describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { loadNationalNppChairs } from "./nppChairs";

describe("native NPC party chairs", () => {
  it("requires current country membership and preserves player authority", async () => {
    const db = createInMemoryDb();
    const parties = Array.from({ length: 5 }, (_, index) => ({
      _id: new ObjectId(),
      countryId: "TER" as const,
      sequentialId: index + 1,
      chairId: null as ObjectId | null,
      chairNppId: new ObjectId(),
    }));
    db.seed(
      "npps",
      parties.map((party, index) => ({
        _id: party.chairNppId,
        countryId: index === 1 ? "US" : "TER",
        party: index === 2 ? "other" : String(party.sequentialId),
        retiredAt: index === 3 ? new Date(0) : null,
        sequentialId: index + 10,
        name: `Leader ${index}`,
      }))
    );
    parties[4]!.chairId = new ObjectId();
    const leaders = await loadNationalNppChairs(db as unknown as Db, parties);
    expect(leaders.size).toBe(1);
    expect(leaders.get(parties[0]!._id.toHexString())).toMatchObject({
      id: parties[0]!.chairNppId.toHexString(),
      name: "Leader 0",
      isNPP: true,
    });
  });
});
