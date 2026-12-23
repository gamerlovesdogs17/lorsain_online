import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { processTerenaCensureLifecycle } from "./host";
import { castTerenaCensureVote, fileTerenaCensureMotion } from "./commands";
import { readTerenaCensure } from "./read";

const TARGET_POSITION = "minister_of_finance";

function fixture() {
  const { db, memory } = createTransactionalMemoryDb();
  const now = new Date("2031-01-01T00:00:00Z");
  const ids = {
    humanMember: new ObjectId(),
    humanOutsider: new ObjectId(),
    labourNpp: new ObjectId(),
    nationalUnionNpp: new ObjectId(),
    regionalNpp: new ObjectId(),
    civicNpp: new ObjectId(),
    presidentNpp: new ObjectId(),
    presidentCharacter: new ObjectId(),
    cabinetMember: new ObjectId(),
  };
  const npp = (
    id: ObjectId,
    name: string,
    party: string,
    seats: number,
    stance: [number, number]
  ) => ({
    _id: id,
    countryId: "TER",
    name,
    party,
    homeState: "P01",
    policies: { economic: stance[0], social: stance[1] },
    retiredAt: null,
    currentOffice: null as unknown,
  });
  memory.seed("npps", [
    npp(ids.labourNpp, "Labour Bloc", "1", 10, [-4, -3]),
    npp(ids.nationalUnionNpp, "National Union Bloc", "2", 5, [4, 3]),
    npp(ids.regionalNpp, "Regional League Bloc", "5", 3, [3, 2]),
    npp(ids.civicNpp, "Civic Reform Bloc", "3", 1, [0, 0]),
    npp(ids.presidentNpp, "President Sera Talin", "5", 0, [3, 2]),
  ]);
  memory.seed("characters", [
    {
      _id: ids.humanMember,
      countryId: "TER",
      name: "Deputy Liora Venn",
      party: "1",
      policies: { economic: -4, social: -3 },
    },
    {
      _id: ids.humanOutsider,
      countryId: "TER",
      name: "Not a member",
      party: "1",
      policies: { economic: -4, social: -3 },
    },
  ]);
  const mandate = (
    officeType: string,
    seatsHeld: number,
    party: string,
    holder: { nppId?: ObjectId; characterId?: ObjectId; name: string; isNPP: boolean }
  ) => ({
    _id: new ObjectId(),
    countryId: "TER",
    officeType,
    state: "P01",
    constituencyId: officeType === "terAssembly" ? "C001" : undefined,
    seatsHeld,
    party,
    characterName: holder.name,
    isNPP: holder.isNPP,
    nppId: holder.nppId ?? null,
    characterId: holder.characterId ?? null,
    electedAt: new Date("2030-06-01T00:00:00Z"),
    termEnds: new Date("2034-06-01T00:00:00Z"),
  });
  memory.seed("electedOfficials", [
    mandate("terAssembly", 10, "1", { nppId: ids.labourNpp, name: "Labour Bloc", isNPP: true }),
    mandate("terAssembly", 1, "1", {
      characterId: ids.humanMember,
      name: "Deputy Liora Venn",
      isNPP: false,
    }),
    mandate("terAssembly", 5, "2", {
      nppId: ids.nationalUnionNpp,
      name: "National Union Bloc",
      isNPP: true,
    }),
    mandate("terAssembly", 3, "5", {
      nppId: ids.regionalNpp,
      name: "Regional League Bloc",
      isNPP: true,
    }),
    mandate("terAssembly", 1, "3", {
      nppId: ids.civicNpp,
      name: "Civic Reform Bloc",
      isNPP: true,
    }),
    mandate("president", 1, "5", {
      nppId: ids.presidentNpp,
      name: "President Sera Talin",
      isNPP: true,
    }),
  ]);
  const regional = (memory.collections
    .get("npps")!
    .docs.find((row) => row._id instanceof ObjectId && row._id.equals(ids.regionalNpp)) ??
    {}) as Record<string, unknown>;
  regional.currentOffice = { type: "parliamentaryCabinet", positionId: TARGET_POSITION };
  memory.seed("cabinetMembers", [cabinetRow(ids, ids.cabinetMember, ids.regionalNpp, now)]);
  memory.seed(
    "politicalParties",
    [
      { seq: 1, name: "Labour Party" },
      { seq: 2, name: "National Union" },
      { seq: 3, name: "Civic Reform Party" },
      { seq: 5, name: "Regional League" },
    ].map((party) => ({
      _id: new ObjectId(),
      countryId: "TER",
      sequentialId: party.seq,
      name: party.name,
      abbreviation: party.name.slice(0, 3),
    }))
  );
  return { db, memory, now, ids };
}

function cabinetRow(
  ids: { regionalNpp: ObjectId; presidentCharacter: ObjectId },
  cabinetMemberId: ObjectId,
  nppId: ObjectId,
  now: Date
) {
  return {
    _id: cabinetMemberId,
    countryId: "TER",
    positionId: TARGET_POSITION,
    characterId: null,
    characterName: "Minister Mira Voss",
    party: "5",
    isNPP: true,
    nppId,
    appointedByPresidentId: ids.presidentCharacter,
    appointedByCharacterId: ids.presidentCharacter,
    appointedAt: now,
    confirmedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

async function seedReplacement(f: ReturnType<typeof fixture>) {
  const newId = new ObjectId();
  f.memory.seed("cabinetMembers", [
    {
      _id: newId,
      countryId: "TER",
      positionId: TARGET_POSITION,
      characterId: new ObjectId(),
      characterName: "Minister Tomas Reed",
      party: "2",
      isNPP: false,
      appointedByPresidentId: f.ids.presidentCharacter,
      appointedByCharacterId: f.ids.presidentCharacter,
      appointedAt: new Date("2031-02-01T00:00:00Z"),
      confirmedAt: new Date("2031-02-01T00:00:00Z"),
      createdAt: new Date("2031-02-01T00:00:00Z"),
      updatedAt: new Date("2031-02-01T00:00:00Z"),
    },
  ]);
  return newId;
}

describe("Terena ministerial censure lifecycle", () => {
  it("files a motion, opens voting, counts the human ballot with autonomous NPC blocs, and removes a censured minister", async () => {
    const f = fixture();
    const filed = await fileTerenaCensureMotion(f.db, {
      characterId: f.ids.humanMember,
      positionId: TARGET_POSITION,
      statement: "The ministry has not answered the Assembly on the budget.",
      now: f.now,
      currentTurn: 10,
    });
    expect(filed.status).toBe(201);
    const motionId = new ObjectId(String(filed.body.motionId));

    const earlyVote = await castTerenaCensureVote(f.db, {
      characterId: f.ids.humanMember,
      motionId,
      choice: "censure",
      now: f.now,
      currentTurn: 11,
    });
    expect(earlyVote.status).toBe(409);

    const between = await processTerenaCensureLifecycle(f.db, f.now, 11);
    expect(between.openedVoting).toBe(0);
    const opened = await processTerenaCensureLifecycle(f.db, f.now, 12);
    expect(opened.openedVoting).toBe(1);
    expect((await f.db.collection("terenaCensureMotions").findOne({ _id: motionId }))?.status).toBe(
      "voting"
    );

    const vote = await castTerenaCensureVote(f.db, {
      characterId: f.ids.humanMember,
      motionId,
      choice: "censure",
      now: f.now,
      currentTurn: 12,
    });
    expect(vote.status).toBe(200);
    const repeated = await castTerenaCensureVote(f.db, {
      characterId: f.ids.humanMember,
      motionId,
      choice: "censure",
      now: f.now,
      currentTurn: 13,
    });
    expect(repeated.status).toBe(200);
    expect(repeated.body.recorded).toBe(false);
    const changed = await castTerenaCensureVote(f.db, {
      characterId: f.ids.humanMember,
      motionId,
      choice: "oppose",
      now: f.now,
      currentTurn: 13,
    });
    expect(changed.status).toBe(409);

    const resolved = await processTerenaCensureLifecycle(f.db, f.now, 15);
    expect(resolved).toMatchObject({
      resolved: 1,
      removed: 1,
      failed: 0,
      npcVotesCast: 4,
    });
    const motion = await f.db.collection("terenaCensureMotions").findOne({ _id: motionId });
    expect(motion?.status).toBe("passed");
    expect(motion?.tally).toMatchObject({
      totalSeats: 20,
      seatsFor: 11,
      seatsAgainst: 8,
      seatsAbstain: 1,
      seatsNotVoting: 0,
      seatsRequired: 11,
      thresholdMet: true,
    });
    expect(motion?.certification).toMatchObject({
      outcome: "removed",
      seatsFor: 11,
      seatsRequired: 11,
      removedCabinetMemberId: f.ids.cabinetMember,
      removedHolderName: "Minister Mira Voss",
    });
    expect(
      await f.db
        .collection("cabinetMembers")
        .countDocuments({ countryId: "TER", positionId: TARGET_POSITION })
    ).toBe(0);
    const regionalNpp = await f.db.collection("npps").findOne({ _id: f.ids.regionalNpp });
    expect((regionalNpp?.currentOffice as { type?: string } | null)?.type).toBe("terAssembly");

    const read = await readTerenaCensure(f.db, {
      viewerCharacterId: f.ids.humanMember,
      currentTurn: 15,
    });
    expect(read.viewer).toMatchObject({ isAssemblyMember: true, canFile: true, canVote: true });
    const seat = read.cabinet.find((row) => row.positionId === TARGET_POSITION);
    expect(seat).toMatchObject({ vacant: true, holderName: null, openMotionId: null });
    expect(read.activeMotions).toHaveLength(0);
    expect(read.history[0]).toMatchObject({ id: motionId.toHexString(), status: "passed" });
    expect(await f.db.collection("newsPosts").countDocuments()).toBeGreaterThan(0);

    const replacementId = await seedReplacement(f);
    const newFiling = await fileTerenaCensureMotion(f.db, {
      characterId: f.ids.humanMember,
      positionId: TARGET_POSITION,
      now: f.now,
      currentTurn: 16,
    });
    expect(newFiling.status).toBe(201);
    const newMotion = await f.db
      .collection("terenaCensureMotions")
      .findOne({ _id: new ObjectId(String(newFiling.body.motionId)) });
    expect(newMotion?.target).toMatchObject({
      cabinetMemberId: replacementId,
      holderName: "Minister Tomas Reed",
      holderKind: "character",
    });
  });

  it("rejects a motion below the threshold, applies the retry cooldown, and keeps the minister in office", async () => {
    const f = fixture();
    const filed = await fileTerenaCensureMotion(f.db, {
      characterId: f.ids.humanMember,
      positionId: TARGET_POSITION,
      now: f.now,
      currentTurn: 20,
    });
    expect(filed.status).toBe(201);
    const motionId = new ObjectId(String(filed.body.motionId));
    await processTerenaCensureLifecycle(f.db, f.now, 22);
    const resolved = await processTerenaCensureLifecycle(f.db, f.now, 25);
    expect(resolved).toMatchObject({ resolved: 1, failed: 1, removed: 0 });
    const motion = await f.db.collection("terenaCensureMotions").findOne({ _id: motionId });
    expect(motion?.status).toBe("failed");
    expect(motion?.tally).toMatchObject({
      seatsFor: 10,
      seatsAgainst: 8,
      seatsAbstain: 1,
      seatsNotVoting: 1,
      seatsRequired: 11,
      thresholdMet: false,
    });
    expect(motion?.retryAfterTurn).toBe(31);
    expect(
      await f.db
        .collection("cabinetMembers")
        .countDocuments({ countryId: "TER", positionId: TARGET_POSITION })
    ).toBe(1);

    const blocked = await fileTerenaCensureMotion(f.db, {
      characterId: f.ids.humanMember,
      positionId: TARGET_POSITION,
      now: f.now,
      currentTurn: 26,
    });
    expect(blocked.status).toBe(409);
    expect(String(blocked.body.error)).toContain("turn 31");
    const allowed = await fileTerenaCensureMotion(f.db, {
      characterId: f.ids.humanMember,
      positionId: TARGET_POSITION,
      now: f.now,
      currentTurn: 31,
    });
    expect(allowed.status).toBe(201);
  });

  it("allows one open motion per office under concurrent duplicate filings", async () => {
    const f = fixture();
    const [first, second] = await Promise.all([
      fileTerenaCensureMotion(f.db, {
        characterId: f.ids.humanMember,
        positionId: TARGET_POSITION,
        now: f.now,
        currentTurn: 40,
      }),
      fileTerenaCensureMotion(f.db, {
        characterId: f.ids.humanMember,
        positionId: TARGET_POSITION,
        now: f.now,
        currentTurn: 40,
      }),
    ]);
    expect([first.status, second.status].sort()).toEqual([201, 409]);
    expect(
      await f.db
        .collection("terenaCensureMotions")
        .countDocuments({ status: { $in: ["debating", "voting"] } })
    ).toBe(1);
  });

  it("rejects filing and voting by identities without active Assembly authority", async () => {
    const f = fixture();
    const outsiderFile = await fileTerenaCensureMotion(f.db, {
      characterId: f.ids.humanOutsider,
      positionId: TARGET_POSITION,
      now: f.now,
      currentTurn: 50,
    });
    expect(outsiderFile.status).toBe(403);
    const filed = await fileTerenaCensureMotion(f.db, {
      characterId: f.ids.humanMember,
      positionId: TARGET_POSITION,
      now: f.now,
      currentTurn: 50,
    });
    const motionId = new ObjectId(String(filed.body.motionId));
    await processTerenaCensureLifecycle(f.db, f.now, 52);
    const outsiderVote = await castTerenaCensureVote(f.db, {
      characterId: f.ids.humanOutsider,
      motionId,
      choice: "censure",
      now: f.now,
      currentTurn: 53,
    });
    expect(outsiderVote.status).toBe(403);
    await f.db.collection("electedOfficials").deleteMany({
      countryId: "TER",
      officeType: "terAssembly",
      characterId: f.ids.humanMember,
    });
    const staleVote = await castTerenaCensureVote(f.db, {
      characterId: f.ids.humanMember,
      motionId,
      choice: "censure",
      now: f.now,
      currentTurn: 53,
    });
    expect(staleVote.status).toBe(403);
    const resolved = await processTerenaCensureLifecycle(f.db, f.now, 55);
    expect(resolved.failed).toBe(1);
    const motion = await f.db.collection("terenaCensureMotions").findOne({ _id: motionId });
    expect(motion?.tally).toMatchObject({ totalSeats: 19, seatsRequired: 11, seatsFor: 10 });
  });

  it("cancels a motion when the office becomes vacant or the holder changes", async () => {
    const vacant = fixture();
    const filedVacant = await fileTerenaCensureMotion(vacant.db, {
      characterId: vacant.ids.humanMember,
      positionId: TARGET_POSITION,
      now: vacant.now,
      currentTurn: 60,
    });
    expect(filedVacant.status).toBe(201);
    await vacant.db.collection("cabinetMembers").deleteOne({ _id: vacant.ids.cabinetMember });
    const cancelledVacant = await processTerenaCensureLifecycle(vacant.db, vacant.now, 61);
    expect(cancelledVacant.cancelled).toBe(1);
    const vacantMotion = await vacant.db
      .collection("terenaCensureMotions")
      .findOne({ _id: new ObjectId(String(filedVacant.body.motionId)) });
    expect(vacantMotion?.status).toBe("cancelled");
    expect(vacantMotion?.cancelReason).toBe("office-vacant");
    expect(vacantMotion?.certification).toMatchObject({ outcome: "cancelled" });

    const changed = fixture();
    const filedChanged = await fileTerenaCensureMotion(changed.db, {
      characterId: changed.ids.humanMember,
      positionId: TARGET_POSITION,
      now: changed.now,
      currentTurn: 70,
    });
    expect(filedChanged.status).toBe(201);
    await changed.db
      .collection("cabinetMembers")
      .updateOne(
        { _id: changed.ids.cabinetMember },
        { $set: { characterName: "Someone Else", nppId: changed.ids.civicNpp } }
      );
    const cancelledChanged = await processTerenaCensureLifecycle(changed.db, changed.now, 71);
    expect(cancelledChanged.cancelled).toBe(1);
    const changedMotion = await changed.db
      .collection("terenaCensureMotions")
      .findOne({ _id: new ObjectId(String(filedChanged.body.motionId)) });
    expect(changedMotion?.status).toBe("cancelled");
    expect(changedMotion?.cancelReason).toBe("holder-changed");
  });
});
