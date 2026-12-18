import { describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { loadTerenaAssemblySpeaker } from "./speakerView";

describe("native Assembly Speaker view", () => {
  it("shows current authority and withdraws it while retained duties are suspended", async () => {
    const db = createInMemoryDb();
    const nppId = new ObjectId(),
      officeId = new ObjectId(),
      mandateId = new ObjectId();
    db.seed("npps", [
      { _id: nppId, countryId: "TER", retiredAt: null, name: "Speaker", sequentialId: 11 },
    ]);
    const holder = {
      countryId: "TER",
      nppId,
      characterId: null,
      isNPP: true,
      party: "1",
      createdAt: new Date(0),
    };
    db.seed("electedOfficials", [
      { ...holder, _id: officeId, officeType: "speaker" },
      { ...holder, _id: mandateId, officeType: "terAssembly", seatsHeld: 1 },
    ]);
    expect(await loadTerenaAssemblySpeaker(db as unknown as Db)).toMatchObject({
      nppId: nppId.toHexString(),
      isNPP: true,
      characterName: "Speaker",
      sequentialId: 11,
    });
    await db
      .collection("electedOfficials")
      .updateOne(
        { _id: mandateId },
        { $set: { terenaDutySuspension: { receiptId: "acting", holderIdentity: `npp:${nppId}` } } }
      );
    expect(await loadTerenaAssemblySpeaker(db as unknown as Db)).toBeNull();
    expect(await db.collection("electedOfficials").countDocuments()).toBe(2);
  });
});
