import { describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { seedTER, seedTERParties } from "./seedTER";
import { checkSeedContract } from "@/lib/seeds/contract/checkSeedContract";

describe("Terena party reference reseeding", () => {
  it("keeps the native 2027 fallback valid without seeding the fictional draft into it", async () => {
    const memory = createInMemoryDb();
    await seedTER(memory as unknown as Db, false, () => {}, "2027-default");
    expect(await memory.collection("states").countDocuments()).toBe(0);
    expect(await memory.collection("politicalParties").countDocuments()).toBe(0);
    expect(checkSeedContract("2027-default")).toEqual([]);
    expect(checkSeedContract("2028-default")).toEqual([
      { dataset: "preset", detail: '"2028-default" is not a shipping preset' },
    ]);
  });
  it("preserves played party state, custom identity and sequential ids on retry", async () => {
    const memory = createInMemoryDb();
    const db = memory as unknown as Db;
    await seedTERParties(db, () => {}, "2028-default");
    const parties = memory.collection("politicalParties");
    const original = await parties.findOne({ countryId: "TER", abbreviation: "LAB" });
    const played = {
      name: "Members' Labour Party",
      color: "#123456",
      treasury: 4_321_000,
      memberCount: 9,
      chairId: new ObjectId(),
      economicPosition: 1.5,
      socialPosition: -0.5,
      transactionApprovalMode: "single",
      updatedAt: new Date("2028-02-01T00:00:00Z"),
    };
    await parties.updateOne({ _id: original!._id }, { $set: played });
    const before = await parties.findOne({ _id: original!._id });
    await seedTERParties(db, () => {}, "2028-default");
    expect(await parties.findOne({ _id: original!._id })).toEqual(before);
    expect(await parties.countDocuments({ countryId: "TER" })).toBe(6);
  });

  it("fills absent seed fields while preserving explicit nulls and custom parties", async () => {
    const memory = createInMemoryDb();
    const id = new ObjectId();
    const customId = new ObjectId();
    memory.seed("politicalParties", [
      {
        _id: id,
        countryId: "TER",
        abbreviation: "LAB",
        isDefault: true,
        sequentialId: 41,
        treasury: 12,
        chairId: null,
      },
      {
        _id: customId,
        countryId: "TER",
        abbreviation: "LAB",
        isDefault: false,
        name: "Local Labour",
        treasury: 77,
        sequentialId: 42,
      },
    ]);
    const parties = memory.collection("politicalParties");
    const customBefore = await parties.findOne({ _id: customId });
    await seedTERParties(memory as unknown as Db, () => {}, "2028-default");
    expect(await parties.findOne({ _id: id })).toMatchObject({
      name: "Labour Party",
      treasury: 12,
      chairId: null,
      sequentialId: 41,
      memberCount: 0,
    });
    expect(await parties.findOne({ _id: customId })).toEqual(customBefore);
  });
});
