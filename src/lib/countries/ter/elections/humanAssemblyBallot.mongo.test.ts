import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import {
  REAL_MONGO_ENABLED,
  startIsolatedMongod,
  stopIsolatedMongod,
  type IsolatedMongod,
} from "@/lib/test-utils/realMongoFixture";
import { initializeLocalReplicaSet } from "@/lib/singleplayer/prepareManagedMongo";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { charactersCollection } from "@/lib/db/repositories/characters";
import {
  terenaAssemblyBallotsCollection,
  TERENA_ASSEMBLY_BALLOT_INDEX,
} from "@/lib/db/repositories/terenaAssemblyBallots";
import {
  castTerenaHumanAssemblyBallot,
  readTerenaHumanAssemblyBallot,
} from "./humanAssemblyBallot";

const suite = REAL_MONGO_ENABLED ? describe : describe.skip;
const NOW = new Date("2030-05-01T12:00:00Z");

suite("Terena human Assembly ballot (isolated real Mongo)", () => {
  let fixture: IsolatedMongod;

  beforeAll(async () => {
    fixture = await startIsolatedMongod("ahd-ter-ballot-", { replicaSet: "ahd-local" });
    await initializeLocalReplicaSet(fixture.client.db("admin").admin(), new URL(fixture.uri).host);
  }, 120_000);

  afterAll(async () => {
    if (fixture) await stopIsolatedMongod(fixture);
  }, 60_000);

  it("enforces one immutable ballot per character and election under concurrent casts", async () => {
    const db = fixture.db;
    await db.dropDatabase();
    await terenaAssemblyBallotsCollection(db).createIndex(TERENA_ASSEMBLY_BALLOT_INDEX.keys, {
      ...TERENA_ASSEMBLY_BALLOT_INDEX.options,
    });
    const electionId = new ObjectId();
    const voterId = new ObjectId();
    const candidateA = new ObjectId();
    const candidateB = new ObjectId();
    await electionsCollection(db).insertOne({
      _id: electionId,
      countryId: "TER",
      electionType: "terAssembly",
      state: "C001",
      status: "active",
      startTurn: 10,
      primaryEndTurn: 18,
      endTurn: 20,
      totalSeats: 9,
    } as never);
    await electionCandidatesCollection(db).insertMany([
      {
        _id: candidateA,
        electionId,
        countryId: "TER",
        characterId: new ObjectId(),
        characterName: "Candidate One",
        party: "1",
        isNPP: true,
        status: "active",
      },
      {
        _id: candidateB,
        electionId,
        countryId: "TER",
        characterId: new ObjectId(),
        characterName: "Candidate Two",
        party: "2",
        isNPP: true,
        status: "active",
      },
    ] as never[]);
    await charactersCollection(db).insertOne({
      _id: voterId,
      countryId: "TER",
      name: "Mira Voss",
      party: "1",
      homeState: "P12",
    } as never);

    const [first, second] = await Promise.all([
      castTerenaHumanAssemblyBallot(db, {
        electionId,
        characterId: voterId,
        preferences: [candidateA.toHexString(), candidateB.toHexString()],
        now: NOW,
        currentTurn: 12,
      }),
      castTerenaHumanAssemblyBallot(db, {
        electionId,
        characterId: voterId,
        preferences: [candidateB.toHexString()],
        now: NOW,
        currentTurn: 12,
      }),
    ]);
    expect([first, second].filter((row) => row.ok)).toHaveLength(1);
    expect([first, second].filter((row) => !row.ok && row.status === 409)).toHaveLength(1);
    const stored = await readTerenaHumanAssemblyBallot(db, electionId, voterId);
    expect(stored).not.toBeNull();
    expect(stored!.weight).toBe(1);
    const before = JSON.stringify(stored);
    const retry = await castTerenaHumanAssemblyBallot(db, {
      electionId,
      characterId: voterId,
      preferences: [candidateB.toHexString()],
      now: new Date(NOW.getTime() + 60_000),
      currentTurn: 13,
    });
    expect(retry).toMatchObject({ ok: false, status: 409 });
    expect(await terenaAssemblyBallotsCollection(db).countDocuments()).toBe(1);
    expect(JSON.stringify(await readTerenaHumanAssemblyBallot(db, electionId, voterId))).toBe(
      before
    );
  }, 60_000);
});
