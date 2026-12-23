import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import { castTerenaJusticeCaseVote, decideTerenaConstitutionalCase } from "../../judicial";
import { processTerenaSpeakerLifecycle } from "../../legislature/speakerElectionHost";
import { readAccountabilityState } from "./shared";
import { readTerenaAccountability } from "./read";
import { processTerenaAccountabilityLifecycle } from "./host";
import {
  castTerenaEmergencyAssemblyVote,
  castTerenaImpeachmentAssemblyVote,
  castTerenaRecallAssemblyVote,
  castTerenaRecallNationalVote,
  declareTerenaEmergency,
  fileTerenaEmergencyTermination,
  fileTerenaImpeachment,
  fileTerenaRecallReferral,
  requestTerenaEmergencyExtension,
} from "./commands";

function fixture(options?: {
  presidentParty?: string;
  presidentStance?: [number, number];
  speakerParty?: string;
  speakerStance?: [number, number];
  foreignMinisterParty?: string;
}) {
  const { db, memory } = createTransactionalMemoryDb();
  Object.defineProperty(db, "databaseName", {
    value: "lorsain-2-test-terena-continuity-accountability",
    configurable: true,
  });
  Object.assign(db.client, { options: { hosts: [{ host: "127.0.0.1" }] } });
  const now = new Date("2031-01-01T00:00:00Z");
  const ids = {
    humanMember: new ObjectId(),
    humanOutsider: new ObjectId(),
    humanVoterA: new ObjectId(),
    humanVoterB: new ObjectId(),
    humanVoterC: new ObjectId(),
    foreignVoter: new ObjectId(),
    presidentNpp: new ObjectId(),
    speakerNpp: new ObjectId(),
    labourNpp: new ObjectId(),
    nationalUnionNpp: new ObjectId(),
    civicNpp: new ObjectId(),
    regionalNpp: new ObjectId(),
    justiceNpp: new ObjectId(),
    financeNpp: new ObjectId(),
    foreignNpp: new ObjectId(),
    courtOne: new ObjectId(),
    courtTwo: new ObjectId(),
    courtThree: new ObjectId(),
  };
  const npp = (
    id: ObjectId,
    name: string,
    party: string,
    stance: [number, number],
    currentOffice: unknown = null
  ) => ({
    _id: id,
    countryId: "TER",
    name,
    party,
    homeState: "P01",
    policies: { economic: stance[0], social: stance[1] },
    retiredAt: null,
    currentOffice,
  });
  const presidentParty = options?.presidentParty ?? "5";
  const presidentStance = options?.presidentStance ?? [3, 2];
  const speakerParty = options?.speakerParty ?? "1";
  const speakerStance = options?.speakerStance ?? [-4, -3];
  const foreignMinisterParty = options?.foreignMinisterParty ?? "2";
  memory.seed("npps", [
    npp(ids.presidentNpp, "President Sera Talin", presidentParty, presidentStance, {
      type: "president",
    }),
    npp(ids.speakerNpp, "Speaker Maren Voss", speakerParty, speakerStance, { type: "speaker" }),
    npp(ids.labourNpp, "Labour Bloc", "1", [-4, -3]),
    npp(ids.nationalUnionNpp, "National Union Bloc", "2", [8, 7]),
    npp(ids.civicNpp, "Civic Reform Bloc", "3", [0, 0]),
    npp(ids.regionalNpp, "Regional League Bloc", "5", [3, 2]),
    npp(ids.justiceNpp, "Justice Minister", "2", [4, 3]),
    npp(ids.financeNpp, "Finance Minister", "1", [-4, -3]),
    npp(ids.foreignNpp, "Foreign Minister", foreignMinisterParty, [4, 3]),
    npp(ids.courtOne, "Justice One", "independent", [0, 0]),
    npp(ids.courtTwo, "Justice Two", "independent", [0, 0]),
    npp(ids.courtThree, "Justice Three", "independent", [0, 0]),
  ]);
  memory.seed("characters", [
    {
      _id: ids.humanMember,
      countryId: "TER",
      name: "Deputy Liora Venn",
      party: "1",
      policies: { economic: -4, social: -3 },
    },
    { _id: ids.humanOutsider, countryId: "TER", name: "Civilian Witness", party: "1" },
    { _id: ids.humanVoterA, countryId: "TER", name: "Voter Amara", party: "2" },
    { _id: ids.humanVoterB, countryId: "TER", name: "Voter Ben", party: "3" },
    { _id: ids.humanVoterC, countryId: "TER", name: "Voter Cora", party: "1" },
    { _id: ids.foreignVoter, countryId: "US", name: "Foreign Visitor", party: "1" },
  ]);
  const official = (
    officeType: string,
    seatsHeld: number,
    party: string,
    holder: { nppId?: ObjectId; characterId?: ObjectId; name: string; isNPP: boolean },
    extra: Record<string, unknown> = {}
  ) => ({
    _id: new ObjectId(),
    countryId: "TER",
    officeType,
    state: "P01",
    ...(officeType === "terAssembly" ? { constituencyId: "C001" } : {}),
    seatsHeld,
    party,
    characterName: holder.name,
    isNPP: holder.isNPP,
    nppId: holder.nppId ?? null,
    characterId: holder.characterId ?? null,
    electedAt: new Date("2030-06-01T00:00:00Z"),
    termEnds: new Date("2034-06-01T00:00:00Z"),
    ...extra,
  });
  memory.seed("electedOfficials", [
    official("terAssembly", 10, "1", { nppId: ids.labourNpp, name: "Labour Bloc", isNPP: true }),
    official("terAssembly", 1, "1", {
      characterId: ids.humanMember,
      name: "Deputy Liora Venn",
      isNPP: false,
    }),
    official("terAssembly", 6, "2", {
      nppId: ids.nationalUnionNpp,
      name: "National Union Bloc",
      isNPP: true,
    }),
    official("terAssembly", 2, "3", {
      nppId: ids.civicNpp,
      name: "Civic Reform Bloc",
      isNPP: true,
    }),
    official("terAssembly", 1, "5", {
      nppId: ids.regionalNpp,
      name: "Regional League Bloc",
      isNPP: true,
    }),
    official("speaker", 0, speakerParty, {
      nppId: ids.speakerNpp,
      name: "Speaker Maren Voss",
      isNPP: true,
    }),
    official("president", 1, presidentParty, {
      nppId: ids.presidentNpp,
      name: "President Sera Talin",
      isNPP: true,
    }),
    official("constitutional_court_justice", 1, "independent", {
      nppId: ids.courtOne,
      name: "Justice One",
      isNPP: true,
    }),
    official("constitutional_court_justice", 1, "independent", {
      nppId: ids.courtTwo,
      name: "Justice Two",
      isNPP: true,
    }),
    official("constitutional_court_justice", 1, "independent", {
      nppId: ids.courtThree,
      name: "Justice Three",
      isNPP: true,
    }),
  ]);
  const cabinet = (positionId: string, nppId: ObjectId, name: string, party: string) => ({
    _id: new ObjectId(),
    countryId: "TER",
    positionId,
    characterId: null,
    characterName: name,
    party,
    isNPP: true,
    nppId,
    appointedByPresidentId: new ObjectId(),
    appointedByCharacterId: null,
    appointedAt: now,
    confirmedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  memory.seed("cabinetMembers", [
    cabinet("minister_of_justice", ids.justiceNpp, "Justice Minister", "2"),
    cabinet("minister_of_finance", ids.financeNpp, "Finance Minister", "1"),
    cabinet(
      "minister_of_foreign_affairs",
      ids.foreignNpp,
      "Foreign Minister",
      foreignMinisterParty
    ),
  ]);
  return { db, memory, now, ids };
}

describe("Terena constitutional accountability lifecycle", () => {
  it("refers a recall, counts human and NPC national votes, removes the President and seats the Speaker as acting President", async () => {
    const f = fixture();
    const filed = await fileTerenaRecallReferral(f.db, {
      characterId: f.ids.humanMember,
      now: f.now,
      currentTurn: 10,
    });
    expect(filed.status).toBe(201);
    const motionId = String(filed.body.motionId);
    expect(filed.body.votingEndsTurn).toBe(13);

    const outsider = await castTerenaRecallAssemblyVote(f.db, {
      characterId: f.ids.humanOutsider,
      motionId,
      choice: "for",
      now: f.now,
      currentTurn: 10,
    });
    expect(outsider.status).toBe(403);
    const vote = await castTerenaRecallAssemblyVote(f.db, {
      characterId: f.ids.humanMember,
      motionId,
      choice: "for",
      now: f.now,
      currentTurn: 10,
    });
    expect(vote.status).toBe(200);
    expect(vote.body.recorded).toBe(true);
    const repeat = await castTerenaRecallAssemblyVote(f.db, {
      characterId: f.ids.humanMember,
      motionId,
      choice: "for",
      now: f.now,
      currentTurn: 11,
    });
    expect(repeat.body.recorded).toBe(false);
    const change = await castTerenaRecallAssemblyVote(f.db, {
      characterId: f.ids.humanMember,
      motionId,
      choice: "against",
      now: f.now,
      currentTurn: 11,
    });
    expect(change.status).toBe(409);

    const referred = await processTerenaAccountabilityLifecycle(f.db, f.now, 11);
    expect(referred.recallAssemblyResolved).toBe(1);
    const afterReferral = (await readAccountabilityState(f.db)).recalls[0]!;
    expect(afterReferral.status).toBe("national_vote");
    expect(afterReferral.nationalVoteStartsTurn).toBe(12);
    expect(afterReferral.nationalVoteEndsTurn).toBe(18);
    expect(afterReferral.assemblyTally).toMatchObject({
      totalSeats: 20,
      seatsRequired: 12,
      thresholdMet: true,
    });

    const earlyNational = await castTerenaRecallNationalVote(f.db, {
      characterId: f.ids.humanVoterA,
      motionId,
      choice: "remove",
      now: f.now,
      currentTurn: 11,
    });
    expect(earlyNational.status).toBe(409);
    for (const characterId of [f.ids.humanVoterA, f.ids.humanVoterB, f.ids.humanVoterC]) {
      const national = await castTerenaRecallNationalVote(f.db, {
        characterId,
        motionId,
        choice: "remove",
        now: f.now,
        currentTurn: 12,
      });
      expect(national.status).toBe(200);
    }
    const duplicate = await castTerenaRecallNationalVote(f.db, {
      characterId: f.ids.humanVoterA,
      motionId,
      choice: "remove",
      now: f.now,
      currentTurn: 12,
    });
    expect(duplicate.body.recorded).toBe(false);
    const foreign = await castTerenaRecallNationalVote(f.db, {
      characterId: f.ids.foreignVoter,
      motionId,
      choice: "remove",
      now: f.now,
      currentTurn: 12,
    });
    expect(foreign.status).toBe(403);

    const casting = await processTerenaAccountabilityLifecycle(f.db, f.now, 12);
    expect(casting.recallNationalResolved).toBe(0);
    expect(casting.npcVotesCast).toBeGreaterThan(0);
    const removing = await processTerenaAccountabilityLifecycle(f.db, f.now, 18);
    expect(removing.recallNationalResolved).toBe(1);
    expect(removing.recallsRemoved).toBe(1);

    const state = await readAccountabilityState(f.db);
    const resolved = state.recalls.find((row) => row.id === motionId)!;
    expect(resolved.status).toBe("removed");
    expect(resolved.nationalTally?.approved).toBe(true);
    expect(resolved.succession).toMatchObject({
      actingIdentity: `npp:${f.ids.speakerNpp.toHexString()}`,
      actingName: "Speaker Maren Voss",
      pending: false,
    });
    const president = await f.db
      .collection("electedOfficials")
      .findOne({ countryId: "TER", officeType: "president" });
    expect(president?.nppId?.equals(f.ids.speakerNpp)).toBe(true);
    expect(president?.isActing).toBe(true);
    const speaker = await f.db.collection("npps").findOne({ _id: f.ids.speakerNpp });
    expect(speaker?.currentOffice).toEqual({ type: "president" });
    const speakerOffice = await f.db
      .collection("electedOfficials")
      .findOne({ countryId: "TER", officeType: "speaker" });
    expect(speakerOffice?.terenaDutySuspension?.receiptId).toBe(motionId);

    const read = await readTerenaAccountability(f.db, {
      viewerCharacterId: f.ids.humanOutsider,
      currentTurn: 18,
    });
    expect(read.viewer.isAssemblyMember).toBe(false);
    expect(read.history.map((row) => row.kind)).toEqual(
      expect.arrayContaining(["recall_filed", "recall_referred", "recall_removed"])
    );
  });

  it("charges a two-thirds impeachment, removes the President after a Court strike, and seats a successor", async () => {
    const f = fixture();
    const filed = await fileTerenaImpeachment(f.db, {
      characterId: f.ids.humanMember,
      now: f.now,
      currentTurn: 20,
    });
    expect(filed.status).toBe(201);
    const motionId = String(filed.body.motionId);
    const vote = await castTerenaImpeachmentAssemblyVote(f.db, {
      characterId: f.ids.humanMember,
      motionId,
      choice: "for",
      now: f.now,
      currentTurn: 20,
    });
    expect(vote.status).toBe(200);

    const charged = await processTerenaAccountabilityLifecycle(f.db, f.now, 23);
    expect(charged.impeachmentAssemblyResolved).toBe(1);
    expect(charged.impeachmentsCharged).toBe(1);
    expect(charged.courtCasesFiled).toBe(1);
    const afterCharge = (await readAccountabilityState(f.db)).impeachments[0]!;
    expect(afterCharge.status).toBe("court");
    expect(afterCharge.caseId).toBe(motionId);
    expect(afterCharge.assemblyTally).toMatchObject({
      totalSeats: 20,
      seatsRequired: 14,
      thresholdMet: true,
    });
    const country = await f.db.collection("countryGameStates").findOne({ _id: "TER" as never });
    const judicial = (country as { terenaJudicial?: { cases?: { id: string; kind: string }[] } })
      ?.terenaJudicial;
    expect(judicial?.cases?.some((row) => row.id === motionId && row.kind === "impeachment")).toBe(
      true
    );

    for (const justice of [f.ids.courtOne, f.ids.courtTwo, f.ids.courtThree]) {
      const cast = await castTerenaJusticeCaseVote(f.db, {
        caseId: motionId,
        justiceIdentity: `npp:${justice.toHexString()}`,
        vote: "strike",
        turn: 24,
        now: f.now,
      });
      expect(cast.ok).toBe(true);
    }
    const decided = await decideTerenaConstitutionalCase(f.db, {
      caseId: motionId,
      turn: 24,
      date: "2031-01-10",
      now: f.now,
    });
    expect(decided.ok).toBe(true);
    if (decided.ok) expect(decided.legalCase.decision).toBe("strike");

    const resolved = await processTerenaAccountabilityLifecycle(f.db, f.now, 24);
    expect(resolved.impeachmentsResolved).toBe(1);
    expect(resolved.impeachmentsRemoved).toBe(1);
    const motion = (await readAccountabilityState(f.db)).impeachments[0]!;
    expect(motion.status).toBe("removed");
    expect(motion.courtDecision).toBe("strike");
    expect(motion.succession).toMatchObject({ pending: false });
    const president = await f.db
      .collection("electedOfficials")
      .findOne({ countryId: "TER", officeType: "president" });
    expect(president?.nppId?.equals(f.ids.speakerNpp)).toBe(true);
    expect(president?.isActing).toBe(true);
  });

  it("impeaches a Minister and the Speaker on the same two-thirds and Court path", async () => {
    const f = fixture({ speakerParty: "5", speakerStance: [4, 3], foreignMinisterParty: "5" });
    const read = await readTerenaAccountability(f.db, {
      viewerCharacterId: f.ids.humanMember,
      currentTurn: 20,
    });
    expect(read.impeachmentTargets.map((row) => row.office)).toEqual(
      expect.arrayContaining(["president", "speaker", "minister"])
    );
    const minister = read.impeachmentTargets.find(
      (row) => row.office === "minister" && row.name === "Foreign Minister"
    )!;
    expect(minister?.officeLabel).toBe("Minister of Foreign Affairs");
    const filedMinister = await fileTerenaImpeachment(f.db, {
      characterId: f.ids.humanMember,
      targetOffice: "minister",
      targetOfficeId: minister.officeId,
      now: f.now,
      currentTurn: 20,
    });
    expect(filedMinister.status).toBe(201);
    const ministerMotionId = String(filedMinister.body.motionId);
    await castTerenaImpeachmentAssemblyVote(f.db, {
      characterId: f.ids.humanMember,
      motionId: ministerMotionId,
      choice: "for",
      now: f.now,
      currentTurn: 20,
    });
    const ministerCharged = await processTerenaAccountabilityLifecycle(f.db, f.now, 23);
    expect(ministerCharged.impeachmentsCharged).toBe(1);
    const afterCharge = (await readAccountabilityState(f.db)).impeachments[0]!;
    expect(afterCharge).toMatchObject({
      status: "court",
      targetOffice: "minister",
      targetOfficeLabel: "Minister of Foreign Affairs",
      assemblyTally: { totalSeats: 20, seatsRequired: 14, thresholdMet: true },
    });
    for (const justice of [f.ids.courtOne, f.ids.courtTwo, f.ids.courtThree]) {
      const cast = await castTerenaJusticeCaseVote(f.db, {
        caseId: ministerMotionId,
        justiceIdentity: `npp:${justice.toHexString()}`,
        vote: "strike",
        turn: 24,
        now: f.now,
      });
      expect(cast.ok).toBe(true);
    }
    await decideTerenaConstitutionalCase(f.db, {
      caseId: ministerMotionId,
      turn: 24,
      date: "2031-01-10",
      now: f.now,
    });
    const ministerResolved = await processTerenaAccountabilityLifecycle(f.db, f.now, 24);
    expect(ministerResolved.impeachmentsRemoved).toBe(1);
    expect((await readAccountabilityState(f.db)).impeachments[0]!.status).toBe("removed");
    expect(
      await f.db
        .collection("cabinetMembers")
        .countDocuments({ countryId: "TER", positionId: "minister_of_foreign_affairs" })
    ).toBe(0);

    const speaker = read.impeachmentTargets.find((row) => row.office === "speaker")!;
    const filedSpeaker = await fileTerenaImpeachment(f.db, {
      characterId: f.ids.humanMember,
      targetOffice: "speaker",
      targetOfficeId: speaker.officeId,
      now: f.now,
      currentTurn: 40,
    });
    expect(filedSpeaker.status).toBe(201);
    const speakerMotionId = String(filedSpeaker.body.motionId);
    await castTerenaImpeachmentAssemblyVote(f.db, {
      characterId: f.ids.humanMember,
      motionId: speakerMotionId,
      choice: "for",
      now: f.now,
      currentTurn: 40,
    });
    const speakerCharged = await processTerenaAccountabilityLifecycle(f.db, f.now, 43);
    expect(speakerCharged.impeachmentsCharged).toBe(1);
    for (const justice of [f.ids.courtOne, f.ids.courtTwo, f.ids.courtThree]) {
      const cast = await castTerenaJusticeCaseVote(f.db, {
        caseId: speakerMotionId,
        justiceIdentity: `npp:${justice.toHexString()}`,
        vote: "strike",
        turn: 44,
        now: f.now,
      });
      expect(cast.ok).toBe(true);
    }
    await decideTerenaConstitutionalCase(f.db, {
      caseId: speakerMotionId,
      turn: 44,
      date: "2031-01-30",
      now: f.now,
    });
    const speakerResolved = await processTerenaAccountabilityLifecycle(f.db, f.now, 44);
    expect(speakerResolved.impeachmentsRemoved).toBe(1);
    const speakerRow = await f.db
      .collection("electedOfficials")
      .findOne({ countryId: "TER", officeType: "speaker" });
    expect(speakerRow?.vacatedAt).toBeTruthy();
    expect((speakerRow?.terenaSpeakerTerm as { status?: string } | undefined)?.status).toBe(
      "ended"
    );
    const replacement = await processTerenaSpeakerLifecycle(f.db, {
      now: f.now,
      currentTurn: 45,
      civilDate: "2031-02-01",
      totalSeats: 20,
    });
    expect(replacement.opened).toBeGreaterThanOrEqual(1);
  });

  it("keeps the President in office when the Court does not convict", async () => {
    const f = fixture();
    const filed = await fileTerenaImpeachment(f.db, {
      characterId: f.ids.humanMember,
      now: f.now,
      currentTurn: 30,
    });
    const motionId = String(filed.body.motionId);
    await processTerenaAccountabilityLifecycle(f.db, f.now, 33);
    for (const [justice, vote] of [
      [f.ids.courtOne, "uphold"],
      [f.ids.courtTwo, "uphold"],
      [f.ids.courtThree, "strike"],
    ] as const) {
      await castTerenaJusticeCaseVote(f.db, {
        caseId: motionId,
        justiceIdentity: `npp:${justice.toHexString()}`,
        vote,
        turn: 34,
        now: f.now,
      });
    }
    const decided = await decideTerenaConstitutionalCase(f.db, {
      caseId: motionId,
      turn: 34,
      date: "2031-01-20",
      now: f.now,
    });
    expect(decided.ok).toBe(true);
    if (decided.ok) expect(decided.legalCase.decision).toBe("uphold");
    const resolved = await processTerenaAccountabilityLifecycle(f.db, f.now, 34);
    expect(resolved.impeachmentsResolved).toBe(1);
    expect(resolved.impeachmentsRemoved).toBe(0);
    const motion = (await readAccountabilityState(f.db)).impeachments[0]!;
    expect(motion.status).toBe("retained");
    const president = await f.db
      .collection("electedOfficials")
      .findOne({ countryId: "TER", officeType: "president" });
    expect(president?.nppId?.equals(f.ids.presidentNpp)).toBe(true);
    expect(president?.isActing).not.toBe(true);
  });

  it("confirms an emergency, approves a bounded extension and expires it at the end of the approved period", async () => {
    const f = fixture({ presidentParty: "1", presidentStance: [-4, -3] });
    const declared = await declareTerenaEmergency(f.db, {
      actorIdentity: `npp:${f.ids.presidentNpp.toHexString()}`,
      reason: "Flood response coordination",
      now: f.now,
      currentTurn: 10,
    });
    expect(declared.status).toBe(201);
    const emergencyId = String(declared.body.emergencyId);
    expect(declared.body).toMatchObject({
      status: "pending_confirmation",
      initialExpiresTurn: 12,
      confirmationDeadlineTurn: 14,
      courtCaseId: emergencyId,
    });
    const state = await readAccountabilityState(f.db);
    const emergency = state.emergencies[0]!;
    const confirmMotionId = emergency.assemblyMotions[0]!.id;
    expect(emergency.assemblyMotions[0]).toMatchObject({ kind: "confirm", status: "open" });

    const humanVote = await castTerenaEmergencyAssemblyVote(f.db, {
      characterId: f.ids.humanMember,
      emergencyId,
      motionId: confirmMotionId,
      choice: "for",
      now: f.now,
      currentTurn: 10,
    });
    expect(humanVote.status).toBe(200);
    const confirmed = await processTerenaAccountabilityLifecycle(f.db, f.now, 11);
    expect(confirmed.emergencyMotionsResolved).toBe(1);
    const afterConfirm = (await readAccountabilityState(f.db)).emergencies[0]!;
    expect(afterConfirm.status).toBe("active");
    expect(afterConfirm.currentExpiresTurn).toBe(13);
    expect(afterConfirm.assemblyMotions[0]).toMatchObject({
      status: "approved",
      tally: { totalSeats: 20, seatsFor: 11, seatsRequired: 11, thresholdMet: true },
    });

    const extension = await requestTerenaEmergencyExtension(f.db, {
      actorIdentity: `npp:${f.ids.presidentNpp.toHexString()}`,
      emergencyId,
      days: 30,
      now: f.now,
      currentTurn: 11,
    });
    expect(extension.status).toBe(201);
    const extensionMotionId = String(extension.body.motionId);
    const extensionVote = await castTerenaEmergencyAssemblyVote(f.db, {
      characterId: f.ids.humanMember,
      emergencyId,
      motionId: extensionMotionId,
      choice: "for",
      now: f.now,
      currentTurn: 11,
    });
    expect(extensionVote.status).toBe(200);
    const extended = await processTerenaAccountabilityLifecycle(f.db, f.now, 12);
    expect(extended.emergencyMotionsResolved).toBe(1);
    const afterExtension = (await readAccountabilityState(f.db)).emergencies[0]!;
    expect(afterExtension.extensions).toHaveLength(1);
    expect(afterExtension.extensions[0]).toMatchObject({ days: 30, newExpiresTurn: 17 });
    expect(afterExtension.currentExpiresTurn).toBe(17);

    const stillActive = await processTerenaAccountabilityLifecycle(f.db, f.now, 17);
    expect(stillActive.emergenciesResolved).toBe(0);
    const expired = await processTerenaAccountabilityLifecycle(f.db, f.now, 18);
    expect(expired.emergenciesResolved).toBe(1);
    const afterExpiry = (await readAccountabilityState(f.db)).emergencies[0]!;
    expect(afterExpiry.status).toBe("expired");
    expect(afterExpiry.resolvedTurn).toBe(18);

    const termination = await fileTerenaEmergencyTermination(f.db, {
      characterId: f.ids.humanMember,
      emergencyId,
      now: f.now,
      currentTurn: 19,
    });
    expect(termination.status).toBe(409);
  });

  it("annuls an emergency after expedited Constitutional Court review strikes it", async () => {
    const f = fixture({ presidentParty: "1", presidentStance: [-4, -3] });
    const declared = await declareTerenaEmergency(f.db, {
      actorIdentity: `npp:${f.ids.presidentNpp.toHexString()}`,
      reason: "Temporary transport restrictions",
      now: f.now,
      currentTurn: 10,
    });
    expect(declared.status).toBe(201);
    const emergencyId = String(declared.body.emergencyId);
    for (const justice of [f.ids.courtOne, f.ids.courtTwo, f.ids.courtThree]) {
      const cast = await castTerenaJusticeCaseVote(f.db, {
        caseId: emergencyId,
        justiceIdentity: `npp:${justice.toHexString()}`,
        vote: "strike",
        turn: 10,
        now: f.now,
      });
      expect(cast.ok).toBe(true);
    }
    const decided = await decideTerenaConstitutionalCase(f.db, {
      caseId: emergencyId,
      turn: 10,
      date: "2031-01-01",
      now: f.now,
    });
    expect(decided.ok).toBe(true);
    if (decided.ok) expect(decided.legalCase.outcome?.invalidatesChallengedAct).toBe(true);
    const resolved = await processTerenaAccountabilityLifecycle(f.db, f.now, 11);
    expect(resolved.emergenciesResolved).toBe(1);
    const emergency = (await readAccountabilityState(f.db)).emergencies[0]!;
    expect(emergency.status).toBe("annulled");
    expect(emergency.courtDecision).toBe("strike");
    expect(emergency.assemblyMotions[0]?.status).toBe("cancelled");
  });
});
