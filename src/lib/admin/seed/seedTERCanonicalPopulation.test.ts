import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import {
  seedTERCanonicalPopulation,
  terenaOpeningId,
} from "@/lib/countries/ter/seedCanonicalPopulation";
import { loadTerenaStartingPopulation } from "@/lib/countries/ter/startingPopulation";
import parties from "@/lib/countries/ter/data/terena_parties.json";
import { seedTER } from "./seedTER";
import { seedWikiPages } from "@/lib/seeds/wiki/seeder";
import { TER_WIKI_PAGES } from "@/lib/countries/ter/wiki/pages";
import { assertSeedContractForReset } from "@/lib/admin/resetPreflight";
let TER_STARTING_POPULATION: Awaited<ReturnType<typeof loadTerenaStartingPopulation>>;
beforeAll(async () => {
  TER_STARTING_POPULATION = await loadTerenaStartingPopulation();
});

function fixture(preset = "2028-default") {
  const db = createInMemoryDb();
  db.seed("gameState", [
    { _id: "current", preset, currentTurn: 0, isActive: false, isProcessing: false },
  ]);
  db.seed(
    "politicalParties",
    parties.parties
      .filter((p) => p.organization_type === "membership_party")
      .map((p, index) => ({
        _id: new ObjectId(),
        sequentialId: index + 1,
        countryId: "TER",
        name: p.name,
        memberCount: 0,
        chairId: null,
      }))
  );
  return db;
}
const options = {
  now: new Date("2028-01-01T00:00:00Z"),
  makePersonality: () => ({ loyalty: 50, ambition: 50, stubbornness: 40 }),
};

describe("canonical Terena population in native collections", () => {
  it("adds approved legal facts only on explicit isolated insertion and preserves changed facts on replay", async () => {
    const db = fixture();
    Object.assign(db, {
      databaseName: "lorsain-2-dev-terena-processing-legal-unit",
      client: { options: { hosts: [{ host: "127.0.0.1" }] } },
    });
    const qualified = { ...options, isolatedPresidentialFacts: true };
    await seedTERCanonicalPopulation(db as unknown as Db, qualified);
    const people = await db.collection("npps").find({}).toArray();
    expect(people.filter((person) => person.terenaPresidentialFacts)).toHaveLength(18);
    const id = terenaOpeningId("npp", "NPC003");
    const changed = { source: "later-native-registry-change", citizenship: "other" };
    await db
      .collection("npps")
      .updateOne({ _id: id }, { $set: { terenaPresidentialFacts: changed } });
    await seedTERCanonicalPopulation(db as unknown as Db, qualified);
    expect((await db.collection("npps").findOne({ _id: id }))?.terenaPresidentialFacts).toEqual(
      changed
    );
    expect(await db.collection("npps").countDocuments()).toBe(
      TER_STARTING_POPULATION.people.length
    );
  });
  it("does not provision facts through an ordinary seed or an unqualified target", async () => {
    const db = fixture();
    await seedTERCanonicalPopulation(db as unknown as Db, options);
    expect(
      (await db.collection("npps").find({}).toArray()).some(
        (person) => person.terenaPresidentialFacts
      )
    ).toBe(false);
    await expect(
      seedTERCanonicalPopulation(db as unknown as Db, {
        ...options,
        isolatedPresidentialFacts: true,
      })
    ).rejects.toThrow("isolated loopback target");
  });
  it("initializes the country foundation while the whole-world preset remains blocked", async () => {
    const { db, memory } = createTransactionalMemoryDb();
    memory.seed("gameState", [
      {
        _id: "current",
        preset: "2028-default",
        currentTurn: 0,
        isActive: false,
        isProcessing: false,
      },
    ]);
    await seedTER(db as unknown as Db, false, () => {}, "2028-default");
    const regions = await db.collection("states").find({ countryId: "TER" }).toArray();
    expect(regions).toHaveLength(21);
    expect(regions.reduce((total, row) => total + Number(row.population), 0)).toBe(72_000_000);
    expect(await db.collection("politicalParties").countDocuments({ countryId: "TER" })).toBe(6);
    expect((await seedTERCanonicalPopulation(db as unknown as Db, options)).nppsCreated).toBe(530);
    expect(
      (await seedWikiPages(db as unknown as Db, new ObjectId(), { pages: TER_WIKI_PAGES })).inserted
    ).toHaveLength(4);
    expect(await db.collection("cabinetMembers").countDocuments()).toBe(12);
    expect(() => assertSeedContractForReset("2028-default")).toThrow(/not a shipping preset/);
  });
  it("seeds 530 politicians, 420 certified Assembly mandates, a President and 12 ministers", async () => {
    const db = fixture();
    const result = await seedTERCanonicalPopulation(db as unknown as Db, options);
    expect(result).toEqual({
      nppsCreated: 530,
      assemblySeats: 420,
      nationalOffices: 422,
      ministries: 12,
      pendingRoles: TER_STARTING_POPULATION.pendingRoles.length,
    });
    expect(
      TER_STARTING_POPULATION.pendingRoles.filter((role) => role.type === "governor")
    ).toHaveLength(21);
    expect(
      TER_STARTING_POPULATION.pendingRoles.filter((role) => role.type === "assembly_speaker")
    ).toHaveLength(0);
    const officials = await db
      .collection("electedOfficials")
      .find({ countryId: "TER", officeType: "terAssembly" })
      .toArray();
    expect(officials).toHaveLength(420);
    const seats: Record<string, number> = {};
    for (const office of officials) {
      expect(office.seatsHeld).toBe(1);
      expect(office.constituencyId).toMatch(/^C\d{3}$/);
      seats[String(office.party)] = (seats[String(office.party)] ?? 0) + 1;
    }
    expect(Object.values(seats).reduce((sum, count) => sum + count, 0)).toBe(420);
    expect(seats).toEqual({
      "1": 128,
      "2": 110,
      "3": 69,
      "4": 41,
      "5": 35,
      "6": 29,
      independent: 8,
    });
    const president = await db
      .collection("npps")
      .findOne({ _id: terenaOpeningId("npp", TER_STARTING_POPULATION.presidentId) });
    expect(president?.name).toBe("Mara Velic");
    expect(president?.avatarUrl).toMatch(/^\/portraits\/terena-photo\/TER-P-\d{4}\.webp$/);
    expect(president?.executiveTermsServed).toEqual({ TER: 2 });
    const ordinary = TER_STARTING_POPULATION.people.find(
      (person) =>
        person.roles.length === 1 &&
        person.roles[0]?.type === "assembly_member" &&
        person.id !== TER_STARTING_POPULATION.speakerId
    );
    expect(ordinary).toBeTruthy();
    const ordinaryNpp = await db
      .collection("npps")
      .findOne({ _id: terenaOpeningId("npp", ordinary!.id) });
    expect(ordinaryNpp?.avatarUrl).toBeUndefined();
    const speaker = await db
      .collection("npps")
      .findOne({ _id: terenaOpeningId("npp", TER_STARTING_POPULATION.speakerId) });
    expect(speaker?.currentOffice).toMatchObject({ type: "terAssembly", constituencyId: "C006" });
    expect(speaker?.policies).toEqual({ economic: -2, social: -1.5 });
    expect(
      await db.collection("cabinetMembers").countDocuments({ countryId: "TER", isNPP: true })
    ).toBe(12);
    const membership = await db.collection("politicalParties").find({}).toArray();
    expect(membership.every((p) => p.memberCount === 0)).toBe(true);
    for (const party of membership) {
      const leader = await db.collection("npps").findOne({ _id: party.chairNppId });
      expect(party.chairNppOpeningApplied).toBe(true);
      expect(party.chairId).toBeNull();
      expect(leader?.party).toBe(String(party.sequentialId));
      const canonical = TER_STARTING_POPULATION.people.find((person) =>
        terenaOpeningId("npp", person.id).equals(party.chairNppId as ObjectId)
      );
      expect(canonical?.roles.some((role) => role.type === "party_leader")).toBe(true);
    }
  });

  it("preserves changed party leadership and does not revive a removed opening chair", async () => {
    const db = fixture();
    await seedTERCanonicalPopulation(db as unknown as Db, options);
    const rows = await db.collection("politicalParties").find({}).toArray();
    const player = new ObjectId();
    await db.collection("politicalParties").updateOne(
      { _id: rows[0]!._id },
      {
        $set: { chairId: player, chairNppId: null },
      }
    );
    await db.collection("politicalParties").updateOne(
      { _id: rows[1]!._id },
      {
        $set: { chairNppId: null },
      }
    );
    await seedTERCanonicalPopulation(db as unknown as Db, options);
    const changed = await db.collection("politicalParties").findOne({ _id: rows[0]!._id });
    expect(changed?.chairId).toEqual(player);
    expect(changed?.chairNppId).toBeNull();
    expect(
      (await db.collection("politicalParties").findOne({ _id: rows[1]!._id }))?.chairNppId
    ).toBeNull();
    expect(await db.collection("npps").countDocuments()).toBe(530);
    expect(await db.collection("electedOfficials").countDocuments()).toBe(422);
  });

  it("keeps an existing player chair when applying the opening leadership marker", async () => {
    const db = fixture();
    const row = await db.collection("politicalParties").findOne({ sequentialId: 1 });
    const player = new ObjectId();
    await db
      .collection("politicalParties")
      .updateOne({ _id: row!._id }, { $set: { chairId: player } });
    await seedTERCanonicalPopulation(db as unknown as Db, options);
    const party = await db.collection("politicalParties").findOne({ _id: row!._id });
    expect(party?.chairId).toEqual(player);
    expect(party?.chairNppId).toBeUndefined();
    expect(party?.chairNppOpeningApplied).toBe(true);
  });

  it("preserves an existing native NPC chair before the opening marker is applied", async () => {
    const db = fixture();
    const person = TER_STARTING_POPULATION.people.find(
      (row) =>
        row.party_id === "PARTY_LAB" && row.roles.some((role) => role.type === "assembly_member")
    )!;
    const chairNppId = terenaOpeningId("npp", person.id);
    await db
      .collection("politicalParties")
      .updateOne({ sequentialId: 1 }, { $set: { chairNppId } });
    await seedTERCanonicalPopulation(db as unknown as Db, options);
    expect(
      (await db.collection("politicalParties").findOne({ sequentialId: 1 }))?.chairNppId
    ).toEqual(chairNppId);
    expect(await db.collection("npps").countDocuments()).toBe(530);
  });

  it("replays without duplicates or resetting changed politicians and consumes no new IDs", async () => {
    const db = fixture();
    await seedTERCanonicalPopulation(db as unknown as Db, options);
    const id = terenaOpeningId("npp", TER_STARTING_POPULATION.presidentId);
    await db
      .collection("npps")
      .updateOne(
        { _id: id },
        { $set: { favorability: 76, avatarUrl: "/uploads/custom-portrait.webp" } }
      );
    const before = await db.collection("counters").findOne({ _id: "npp" });
    expect((await seedTERCanonicalPopulation(db as unknown as Db, options)).nppsCreated).toBe(0);
    expect((await db.collection("npps").findOne({ _id: id }))?.favorability).toBe(76);
    expect((await db.collection("npps").findOne({ _id: id }))?.avatarUrl).toBe(
      "/uploads/custom-portrait.webp"
    );
    expect(await db.collection("npps").countDocuments()).toBe(530);
    expect(await db.collection("electedOfficials").countDocuments()).toBe(422);
    expect(await db.collection("counters").findOne({ _id: "npp" })).toEqual(before);
  });

  it("refuses the fallback world, a running world, players, missing parties or unrelated officeholders", async () => {
    const old = fixture("2027-default");
    await expect(seedTERCanonicalPopulation(old as unknown as Db, options)).rejects.toThrow(
      /opening/
    );
    expect(await old.collection("npps").countDocuments()).toBe(0);
    const running = fixture();
    await running
      .collection("gameState")
      .updateOne({ _id: "current" }, { $set: { currentTurn: 10 } });
    await expect(seedTERCanonicalPopulation(running as unknown as Db, options)).rejects.toThrow(
      /opening/
    );
    const played = fixture();
    played.seed("characters", [{ _id: new ObjectId() }]);
    await expect(seedTERCanonicalPopulation(played as unknown as Db, options)).rejects.toThrow(
      /opening/
    );
    const missing = fixture();
    await missing.collection("politicalParties").deleteMany({});
    await expect(seedTERCanonicalPopulation(missing as unknown as Db, options)).rejects.toThrow(
      /Missing native party/
    );
    const occupied = fixture();
    occupied.seed("electedOfficials", [{ _id: new ObjectId(), countryId: "TER" }]);
    await expect(seedTERCanonicalPopulation(occupied as unknown as Db, options)).rejects.toThrow(
      /unrelated/
    );
  });
});
