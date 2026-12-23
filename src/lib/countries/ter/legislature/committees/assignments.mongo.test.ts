/**
 * Real-mongod concurrency proof for Terena committee assignment requests.
 *
 * Opt-in only: runs when `AHD_TEST_REAL_MONGO=1`. Boots the shared isolated
 * mongod fixture and races two assignment requests over separate clients.
 * The two-committee cap spans six committee documents, so without shared
 * custody the concurrent requests both observed one occupied seat and both
 * committed a second pending request.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoClient, ObjectId, type Db } from "mongodb";
import {
  REAL_MONGO_ENABLED,
  startIsolatedMongod,
  stopIsolatedMongod,
  type IsolatedMongod,
} from "@/lib/test-utils/realMongoFixture";
import { initializeLocalReplicaSet } from "@/lib/singleplayer/prepareManagedMongo";
import { requestCommitteeAssignment } from "./assignments";
import {
  TERENA_COMMITTEES_COLLECTION,
  syncTerenaCommittees,
  type TerenaCommitteeDocument,
} from "./host";

const ENABLED = REAL_MONGO_ENABLED;
const NOW = new Date("2038-06-01T12:00:00Z");
const TERM = {
  pollDate: "2038-05-16",
  assumptionDate: "2038-06-01",
  termEnd: "2042-06-01",
  cycle: 2038,
  status: "sitting",
};

describe.runIf(ENABLED)("Terena committee assignment race against isolated mongod", () => {
  let fixture: IsolatedMongod | null = null;
  let db: Db;

  beforeAll(async () => {
    fixture = await startIsolatedMongod("ahd-committee-race-", { replicaSet: "ahd-local" });
    await initializeLocalReplicaSet(fixture.client.db("admin").admin(), new URL(fixture.uri).host);
    db = fixture.db;
  }, 120_000);

  afterAll(async () => {
    await stopIsolatedMongod(fixture);
    fixture = null;
  }, 120_000);

  it("allows only one of two concurrent requests to cross the two-seat limit", async () => {
    const parties = [
      {
        _id: new ObjectId(),
        countryId: "TER",
        sequentialId: 1,
        name: "Labour Party",
        color: "#c0392b",
      },
      {
        _id: new ObjectId(),
        countryId: "TER",
        sequentialId: 2,
        name: "National Union",
        color: "#2c3e50",
      },
    ];
    const members = Array.from({ length: 10 }, () => new ObjectId());
    const memberId = (id: ObjectId) => `player:${id.toHexString()}`;
    await db
      .collection<{ _id: string; countryId: string; createdAt: Date; updatedAt: Date }>(
        "countryGameStates"
      )
      .insertOne({ _id: "TER", countryId: "TER", createdAt: NOW, updatedAt: NOW });
    await db.collection("politicalParties").insertMany(parties);
    await db.collection("characters").insertMany(
      members.map((id, index) => ({
        _id: id,
        countryId: "TER",
        name: `Member ${index}`,
        party: index < 5 ? "1" : "2",
        avatarUrl: null,
        sequentialId: 200 + index,
      }))
    );
    await db.collection("electedOfficials").insertMany(
      members.map((id, index) => ({
        _id: new ObjectId(),
        countryId: "TER",
        officeType: "terAssembly",
        characterId: id,
        characterName: `Member ${index}`,
        party: index < 5 ? "1" : "2",
        isNPP: false,
        seatsHeld: 1,
        constituencyId: `C${String(index + 1).padStart(3, "0")}`,
        terenaAssemblyTerm: TERM,
      }))
    );
    await syncTerenaCommittees(db, { now: NOW, currentTurn: 501 });

    const target = members[0]!;
    const targetId = memberId(target);
    const docs = await db
      .collection<TerenaCommitteeDocument>(TERENA_COMMITTEES_COLLECTION)
      .find({})
      .toArray();
    let kept = false;
    for (const doc of docs) {
      if (!doc.members.some((row) => row.memberId === targetId)) continue;
      if (!kept) {
        kept = true;
        continue;
      }
      await db
        .collection<TerenaCommitteeDocument>(TERENA_COMMITTEES_COLLECTION)
        .updateOne({ _id: doc._id }, { $pull: { members: { memberId: targetId } } });
    }
    expect(kept).toBe(true);
    const openIds = docs
      .filter((doc) => !doc.members.some((row) => row.memberId === targetId))
      .map((doc) => doc._id)
      .slice(0, 2);
    expect(openIds).toHaveLength(2);

    const clients = await Promise.all(
      openIds.map(async () => {
        const client = new MongoClient(fixture!.uri);
        await client.connect();
        return client;
      })
    );
    try {
      const results = await Promise.all(
        openIds.map((committeeId, index) =>
          requestCommitteeAssignment(clients[index]!.db(fixture!.dbName), {
            committeeId,
            characterId: target,
            now: NOW,
            currentTurn: 502,
          })
        )
      );
      expect(results.filter((row) => row.status === 200)).toHaveLength(1);
      expect(results.filter((row) => row.status === 409)).toHaveLength(1);
      const updated = await db
        .collection<TerenaCommitteeDocument>(TERENA_COMMITTEES_COLLECTION)
        .find({ _id: { $in: openIds } })
        .toArray();
      const pending = updated
        .flatMap((doc) => doc.assignmentRequests ?? [])
        .filter((request) => request.memberId === targetId && request.status === "pending");
      expect(pending).toHaveLength(1);
    } finally {
      await Promise.all(clients.map((client) => client.close().catch(() => {})));
    }
  }, 120_000);
});
