import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { MongoClient, ObjectId } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

async function main() {
  const [arg, ...extra] = process.argv.slice(2);
  const database = arg?.replace(/^--database=/, "");
  const general = extra.includes("--general-succession");
  const replacement = extra.includes("--acting-replacement");
  if (
    !arg?.startsWith("--database=") ||
    extra.some((value) => !["--general-succession", "--acting-replacement"].includes(value)) ||
    (replacement && !general) ||
    !database ||
    !/^lorsain-2-test-terena-continuity-[a-z0-9-]+$/.test(database)
  )
    throw new Error("Supply a fresh --database=lorsain-2-test-terena-continuity-<id>");
  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.NEXT_PUBLIC_BASE_URL = "http://127.0.0.1:3010";
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    process.env[key] = randomBytes(32).toString("hex");
  for (const key of [
    "CLOUDFLARE_R2_ACCOUNT_ID",
    "CLOUDFLARE_R2_ACCESS_KEY_ID",
    "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
    "CLOUDFLARE_R2_BUCKET_NAME",
  ])
    delete process.env[key];
  const deniedExternalRequests: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (resource, init) => {
    const url = new URL(
      typeof resource === "string"
        ? resource
        : resource instanceof URL
          ? resource.href
          : resource.url
    );
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
      deniedExternalRequests.push(url.origin);
      throw new Error("External requests are disabled in this isolated fixture");
    }
    return originalFetch(resource, init);
  };
  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db();
    assertLocalReplicaPrimary(await db.admin().command({ hello: 1 }));
    assert.equal(
      (await db.listCollections().toArray()).length,
      0,
      "Existing databases are never reset"
    );
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { gameConfigCollection } = await import("../../src/lib/db/repositories/gameConfig");
    const { seedTER } = await import("../../src/lib/admin/seed/seedTER");
    const { withSessionDb } = await import("../../src/lib/db/sessionDb");
    const { electedOfficialsCollection } =
      await import("../../src/lib/db/repositories/electedOfficials");
    const { nppsCollection } = await import("../../src/lib/db/repositories/npps");
    const { cabinetMembersCollection } =
      await import("../../src/lib/db/repositories/cabinetMembers");
    const { electionsCollection } = await import("../../src/lib/db/repositories/elections");
    const { electionCandidatesCollection } =
      await import("../../src/lib/db/repositories/electionCandidates");
    const { electionVoteTalliesCollection } =
      await import("../../src/lib/db/repositories/electionVoteTallies");
    const { resignNppExecutiveOffice } =
      await import("../../src/lib/elections/resignExecutiveOffice");
    const { processTerenaPresidentialTransition } =
      await import("../../src/lib/countries/ter/elections/presidentialTransition");
    const { buildTerenaPresidentialMandate } =
      await import("../../src/lib/countries/ter/rules/presidentialElection");
    const now = new Date("2026-12-16T18:00:00Z");
    await gameStateCollection(db).insertOne({
      _id: "current",
      preset: "2028-default",
      worldEpochId: database,
      currentTurn: 0,
      currentYear: 2028,
      startingYear: 2028,
      isActive: false,
      isProcessing: false,
    } as never);
    await gameConfigCollection(db).insertOne({
      _id: "default",
      ledgerShadow: true,
      treasuryCashLedgerEnabled: true,
      moneySupplyEnabled: true,
    } as never);
    await seedTER(db, false, () => {}, "2028-default", {
      canonicalPopulation: true,
      corporations: true,
      sovereignDebt: true,
      treasury: true,
      production: true,
      monetaryStocks: true,
    });
    assert.equal(await nppsCollection(db).countDocuments(), 539);
    if (general) {
      await verifyGeneralSuccession(db, now, replacement);
      assert.deepEqual(deniedExternalRequests, []);
      return;
    }
    const incumbentOffice = await electedOfficialsCollection(db).findOne({
      countryId: "TER",
      officeType: "president",
    });
    assert(incumbentOffice?.nppId);
    const incumbent = await nppsCollection(db).findOne({ _id: incumbentOffice.nppId });
    assert(incumbent);
    const held = await electedOfficialsCollection(db)
      .find({ countryId: "TER", nppId: { $exists: true } })
      .toArray();
    const cabinet = await cabinetMembersCollection(db)
      .find({ countryId: "TER" })
      .sort({ positionId: 1 })
      .toArray();
    const excluded = [...held.map((o) => o.nppId), ...cabinet.map((o) => o.nppId)].filter(
      (id): id is ObjectId => !!id
    );
    const winner = await nppsCollection(db).findOne({
      countryId: "TER",
      _id: { $nin: excluded },
      currentOffice: null,
      retiredAt: null,
    });
    assert(winner, "A canonical unencumbered identity is required; no new politician is created");
    const openingTerms = winner.executiveTermsServed?.TER ?? 0;
    const electionId = new ObjectId(),
      candidateId = new ObjectId();
    await electionsCollection(db).insertOne({
      _id: electionId,
      countryId: "TER",
      electionType: "president",
      state: "TER",
      cycle: 1,
      electionYear: 2028,
      totalSeats: 1,
      status: "completed",
      createdAt: now,
      updatedAt: now,
      terenaPresidentialMandate: buildTerenaPresidentialMandate("2028-10-14"),
    } as never);
    await electionCandidatesCollection(db).insertOne({
      _id: candidateId,
      electionId,
      characterId: winner._id,
      nppId: winner._id,
      isNPP: true,
      characterName: winner.name,
      party: winner.party ?? "independent",
      status: "active",
      enteredAt: now,
    } as never);
    await electionVoteTalliesCollection(db).insertOne({
      _id: electionId,
      electionId,
      state: "TER",
      countingMethod: "pr_stv",
      finalized: false,
      updatedAt: now,
      totalVotes: { [candidateId.toHexString()]: 100 },
      candidateNames: { [candidateId.toHexString()]: winner.name },
      candidateParties: { [candidateId.toHexString()]: winner.party ?? "independent" },
      turnSnapshots: [],
      rankedBallots: [{ preferences: [candidateId.toHexString()], weight: 100 }],
    } as never);
    await gameStateCollection(db).updateOne(
      { _id: "current" },
      { $set: { currentTurn: 49, currentYear: 2029 } }
    );
    assert.deepEqual(await processTerenaPresidentialTransition(db, now, 49), {
      certified: 1,
      assumed: 0,
    });
    const certificate = (await electionsCollection(db).findOne({ _id: electionId }))!
      .terenaPresidentialMandate!.certification;
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        await resignNppExecutiveOffice(tx, incumbentOffice, incumbent, now);
        assert.equal(
          (await electedOfficialsCollection(tx).findOne({ _id: incumbentOffice._id }))?.isActing,
          true
        );
        throw new Error("deliberate continuity rollback");
      }),
      /deliberate continuity rollback/
    );
    assert.equal(
      (
        await electedOfficialsCollection(db).findOne({ _id: incumbentOffice._id })
      )?.nppId?.toHexString(),
      incumbent._id.toHexString()
    );
    assert.equal(
      (await electionsCollection(db).findOne({ _id: electionId }))?.terenaPresidentialMandate
        ?.actingAppointment,
      undefined
    );
    const attempts = await Promise.allSettled([
      resignNppExecutiveOffice(db, incumbentOffice, incumbent, now),
      resignNppExecutiveOffice(db, incumbentOffice, incumbent, now),
    ]);
    assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(attempts.filter((r) => r.status === "rejected").length, 1);
    const acting = await electedOfficialsCollection(db).findOne({ _id: incumbentOffice._id });
    assert.equal(acting?.nppId?.toHexString(), winner._id.toHexString());
    assert.equal(acting?.isActing, true);
    assert.equal(acting?.termEnds?.toISOString(), "2029-01-20T00:00:00.000Z");
    assert.equal(
      (await nppsCollection(db).findOne({ _id: winner._id }))?.executiveTermsServed?.TER ?? 0,
      openingTerms
    );
    assert.deepEqual(
      await cabinetMembersCollection(db)
        .find({ countryId: "TER" })
        .sort({ positionId: 1 })
        .toArray(),
      cabinet
    );
    const { billsCollection } = await import("../../src/lib/db/repositories/bills");
    const { executePresidentialBillAction } = await import("../../src/lib/presidentialBillAction");
    const billId = new ObjectId();
    await billsCollection(db).insertOne({
      _id: billId,
      countryId: "TER",
      title: "Hypothetical continuity authority fixture",
      summary: "Authored enrolled-bill input for native acting authority verification",
      status: "enrolled",
      originChamber: "terAssembly",
      currentChamber: "terAssembly",
      stateId: "ter_national",
      category: "economic",
      sponsorId: null,
      sponsorNppId: incumbent._id,
      sponsorName: incumbent.name,
      sponsorParty: incumbent.party ?? "independent",
      coSponsors: [],
      votes: {},
      votesFor: 420,
      votesAgainst: 0,
      votesAbstain: 0,
      proposedAt: now,
      createdAt: now,
      updatedAt: now,
      provisions: [],
    } as never);
    assert.equal(
      (
        await executePresidentialBillAction(
          db,
          billId,
          incumbent._id,
          "veto",
          "Former holder",
          "npp"
        )
      ).success,
      false
    );
    assert.equal(
      (
        await executePresidentialBillAction(
          db,
          billId,
          winner._id,
          "veto",
          "Acting presidential objections",
          "npp"
        )
      ).success,
      true
    );
    assert.equal((await billsCollection(db).findOne({ _id: billId }))?.status, "veto_override");
    assert.equal(
      (await billsCollection(db).findOne({ _id: billId }))?.vetoedByNppId?.toHexString(),
      winner._id.toHexString()
    );
    assert.deepEqual(await processTerenaPresidentialTransition(db, now, 49), {
      certified: 0,
      assumed: 0,
    });
    assert.deepEqual(
      (await electionsCollection(db).findOne({ _id: electionId }))?.terenaPresidentialMandate
        ?.certification,
      certificate
    );
    await gameStateCollection(db).updateOne({ _id: "current" }, { $set: { currentTurn: 52 } });
    assert.deepEqual(await processTerenaPresidentialTransition(db, now, 52), {
      certified: 0,
      assumed: 1,
    });
    assert.equal(
      (await electedOfficialsCollection(db).findOne({ _id: incumbentOffice._id }))?.isActing,
      false
    );
    assert.equal(
      (
        await electedOfficialsCollection(db).findOne({ _id: incumbentOffice._id })
      )?.termEnds?.toISOString(),
      "2034-01-20T00:00:00.000Z"
    );
    assert.equal(
      (await nppsCollection(db).findOne({ _id: winner._id }))?.executiveTermsServed?.TER,
      openingTerms + 1
    );
    assert.deepEqual(await processTerenaPresidentialTransition(db, now, 52), {
      certified: 0,
      assumed: 0,
    });
    assert.deepEqual(
      await cabinetMembersCollection(db)
        .find({ countryId: "TER" })
        .sort({ positionId: 1 })
        .toArray(),
      cabinet
    );
    assert.equal(await nppsCollection(db).countDocuments(), 539);
    assert.equal(
      await electedOfficialsCollection(db).countDocuments({
        countryId: "TER",
        officeType: "vicePresident",
      }),
      0
    );
    assert.deepEqual(deniedExternalRequests, []);
    console.log(
      JSON.stringify({
        fixture: database,
        nativeResignation: "passed",
        actingAppointment: "persisted",
        actingPresidentialAuthority: "native veto persisted; former incumbent rejected",
        immediateCivilDate: "2029-01-01",
        rollback: "passed",
        concurrentResignation: "one winner",
        regularAssumption: "2029-01-20 observed at native period 52",
        countedTermsAdded: 1,
        cabinetPreserved: cabinet.length,
        politicalAndBusinessNpcs: 539,
        replay: "passed",
        ordinaryPlayerAdmission: "closed",
        completeWorldTurns: "not executed",
        fixtureClockInputs: [49, 52],
        externalRequests: deniedExternalRequests,
      })
    );
  } finally {
    await client.close();
    const pending = global._mongoClientPromise;
    global._mongoClientPromise = undefined;
    await (await pending?.catch(() => null))?.close();
    globalThis.fetch = originalFetch;
  }
}

async function verifyGeneralSuccession(db: import("mongodb").Db, now: Date, replacement: boolean) {
  const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
  const { electedOfficialsCollection } =
    await import("../../src/lib/db/repositories/electedOfficials");
  const { cabinetMembersCollection } = await import("../../src/lib/db/repositories/cabinetMembers");
  const { nppsCollection } = await import("../../src/lib/db/repositories/npps");
  const { electionsCollection } = await import("../../src/lib/db/repositories/elections");
  const { electionCandidatesCollection } =
    await import("../../src/lib/db/repositories/electionCandidates");
  const { electionVoteTalliesCollection } =
    await import("../../src/lib/db/repositories/electionVoteTallies");
  const { withSessionDb } = await import("../../src/lib/db/sessionDb");
  const { resignNppExecutiveOffice } =
    await import("../../src/lib/elections/resignExecutiveOffice");
  const { processTerenaPresidentialTransition } =
    await import("../../src/lib/countries/ter/elections/presidentialTransition");
  const { buildTerenaPresidentialMandate } =
    await import("../../src/lib/countries/ter/rules/presidentialElection");
  const { hasSuspendedTerenaDuties } = await import("../../src/lib/countries/ter/actingDuties");
  const { seatedTerenaSpeaker } =
    await import("../../src/lib/countries/ter/legislature/scheduling");
  const original = await electedOfficialsCollection(db).findOne({
    countryId: "TER",
    officeType: "president",
  });
  const speaker = await seatedTerenaSpeaker(db, "npp");
  assert(original?.nppId && speaker);
  const incumbent = await nppsCollection(db).findOne({ _id: original.nppId });
  const speakerPerson = await nppsCollection(db).findOne({ _id: speaker.id });
  assert(incumbent && speakerPerson);
  const cabinet = await cabinetMembersCollection(db)
    .find({ countryId: "TER" })
    .sort({ positionId: 1 })
    .toArray();
  await gameStateCollection(db).updateOne({ _id: "current" }, { $set: { currentTurn: 29 } });
  await assert.rejects(
    withSessionDb(db, async (tx) => {
      await resignNppExecutiveOffice(tx, original, incumbent, now);
      throw new Error("general succession rollback");
    }),
    /general succession rollback/
  );
  assert.equal(
    (await electedOfficialsCollection(db).findOne({ _id: original._id }))?.nppId?.toHexString(),
    original.nppId.toHexString()
  );
  assert.equal(
    (await nppsCollection(db).findOne({ _id: speaker.id }))?.currentOffice?.type,
    speakerPerson.currentOffice?.type
  );
  const attempts = await Promise.allSettled([
    resignNppExecutiveOffice(db, original, incumbent, now),
    resignNppExecutiveOffice(db, original, incumbent, now),
  ]);
  assert.equal(attempts.filter((row) => row.status === "fulfilled").length, 1);
  const acting = await electedOfficialsCollection(db).findOne({ _id: original._id });
  assert.equal(acting?.nppId?.toHexString(), speaker.id.toHexString());
  assert.equal(acting?.isActing, true);
  assert.deepEqual(acting?.termEnds, original.termEnds);
  assert.equal(await seatedTerenaSpeaker(db, "npp"), null);
  assert(
    hasSuspendedTerenaDuties(
      (await electedOfficialsCollection(db).findOne({ _id: speaker.mandate._id }))!
    )
  );
  assert.equal(await electionsCollection(db).countDocuments(), 0);
  assert.equal(await electionCandidatesCollection(db).countDocuments(), 0);
  if (replacement) {
    assert(acting?.terenaPresidentialVacancy && acting.nppId);
    const actingPerson = (await nppsCollection(db).findOne({ _id: acting.nppId }))!;
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        await resignNppExecutiveOffice(tx, acting, actingPerson, now);
        throw new Error("acting replacement rollback");
      }),
      /acting replacement rollback/
    );
    assert.equal(
      (await electedOfficialsCollection(db).findOne({ _id: original._id }))?.nppId?.toHexString(),
      acting.nppId.toHexString()
    );
    assert.equal(await seatedTerenaSpeaker(db, "npp"), null);
    const attempts = await Promise.allSettled([
      resignNppExecutiveOffice(db, acting, actingPerson, now),
      resignNppExecutiveOffice(db, acting, actingPerson, now),
    ]);
    assert.equal(attempts.filter((row) => row.status === "fulfilled").length, 1);
    assert.equal(
      (await seatedTerenaSpeaker(db, "npp"))?.id.toHexString(),
      speaker.id.toHexString()
    );
    const successiveHolders: string[] = [speaker.id.toHexString()];
    for (const positionId of [
      "minister_of_justice",
      "minister_of_finance",
      "minister_of_foreign_affairs",
    ]) {
      const current: import("../../src/lib/db/types/officials").ElectedOfficial =
        (await electedOfficialsCollection(db).findOne({ _id: original._id }))!;
      const retained = cabinet.find((row) => row.positionId === positionId)!;
      assert(retained.nppId && current.nppId);
      assert.equal(current.nppId.toHexString(), retained.nppId.toHexString());
      assert.deepEqual(current.termEnds, original.termEnds);
      assert.deepEqual(current.terenaPresidentialVacancy?.origin, {
        receiptId: acting.terenaPresidentialVacancy.receiptId,
        civilDate: "2028-08-01",
        turn: 29,
      });
      assert(!successiveHolders.includes(current.nppId.toHexString()));
      successiveHolders.push(current.nppId.toHexString());
      assert(
        hasSuspendedTerenaDuties(
          (await cabinetMembersCollection(db).findOne({ _id: retained._id }))!
        )
      );
      const currentPerson = (await nppsCollection(db).findOne({ _id: current.nppId }))!;
      if (positionId === "minister_of_foreign_affairs") {
        await assert.rejects(
          resignNppExecutiveOffice(db, current, currentPerson, now),
          /no available constitutional successor/
        );
        assert.equal(
          (
            await electedOfficialsCollection(db).findOne({ _id: original._id })
          )?.nppId?.toHexString(),
          current.nppId.toHexString()
        );
      } else {
        await resignNppExecutiveOffice(db, current, currentPerson, now);
        assert(
          !hasSuspendedTerenaDuties(
            (await cabinetMembersCollection(db).findOne({ _id: retained._id }))!
          )
        );
      }
    }
    assert.equal(await nppsCollection(db).countDocuments(), 539);
    assert.equal(
      await electedOfficialsCollection(db).countDocuments({
        countryId: "TER",
        officeType: "terAssembly",
        seatsHeld: 1,
      }),
      420
    );
    assert.equal(await cabinetMembersCollection(db).countDocuments({ countryId: "TER" }), 12);
    assert.equal(await electionsCollection(db).countDocuments(), 0);
    assert.equal(await electionCandidatesCollection(db).countDocuments(), 0);
    console.log(
      JSON.stringify({
        fixture: db.databaseName,
        actingReplacement: "Speaker, Justice, Finance, Foreign",
        originalCivilDate: "2028-08-01",
        rollback: "passed",
        concurrency: "one winner",
        successionCycles: 0,
        exhaustion: "refused with final holder preserved",
        retainedAssemblyMandates: 420,
        retainedMinistries: 12,
        completeWorldTurns: "not executed",
        ordinaryPlayerAdmission: "closed",
      })
    );
    return;
  }
  const winner = await nppsCollection(db).findOne({
    countryId: "TER",
    currentOffice: null,
    retiredAt: null,
    _id: { $ne: original.nppId },
  });
  assert(winner);
  const electionId = new ObjectId(),
    candidateId = new ObjectId();
  await electionsCollection(db).insertOne({
    _id: electionId,
    countryId: "TER",
    electionType: "president",
    state: "TER",
    cycle: 1,
    electionYear: 2028,
    totalSeats: 1,
    status: "completed",
    createdAt: now,
    updatedAt: now,
    terenaPresidentialMandate: buildTerenaPresidentialMandate("2028-10-14"),
  } as never);
  await electionCandidatesCollection(db).insertOne({
    _id: candidateId,
    electionId,
    characterId: winner._id,
    nppId: winner._id,
    isNPP: true,
    characterName: winner.name,
    party: winner.party ?? "independent",
    status: "active",
    enteredAt: now,
  } as never);
  await electionVoteTalliesCollection(db).insertOne({
    _id: electionId,
    electionId,
    state: "TER",
    countingMethod: "pr_stv",
    finalized: false,
    updatedAt: now,
    totalVotes: { [candidateId.toHexString()]: 100 },
    candidateNames: { [candidateId.toHexString()]: winner.name },
    candidateParties: { [candidateId.toHexString()]: winner.party ?? "independent" },
    turnSnapshots: [],
    rankedBallots: [{ preferences: [candidateId.toHexString()], weight: 100 }],
  } as never);
  await gameStateCollection(db).updateOne(
    { _id: "current" },
    { $set: { currentTurn: 49, currentYear: 2029 } }
  );
  assert.deepEqual(await processTerenaPresidentialTransition(db, now, 49), {
    certified: 1,
    assumed: 0,
  });
  await gameStateCollection(db).updateOne({ _id: "current" }, { $set: { currentTurn: 52 } });
  await assert.rejects(
    withSessionDb(db, async (tx) => {
      await processTerenaPresidentialTransition(tx, now, 52);
      throw new Error("restoration rollback");
    }),
    /restoration rollback/
  );
  assert.equal(await seatedTerenaSpeaker(db, "npp"), null);
  assert.deepEqual(await processTerenaPresidentialTransition(db, now, 52), {
    certified: 0,
    assumed: 1,
  });
  assert.equal((await seatedTerenaSpeaker(db, "npp"))?.id.toHexString(), speaker.id.toHexString());
  assert.deepEqual(
    (await nppsCollection(db).findOne({ _id: speaker.id }))?.currentOffice,
    speakerPerson.currentOffice
  );
  assert.equal(
    (await nppsCollection(db).findOne({ _id: speaker.id }))?.executiveTermsServed?.TER ?? 0,
    speakerPerson.executiveTermsServed?.TER ?? 0
  );
  assert.deepEqual(
    await cabinetMembersCollection(db).find({ countryId: "TER" }).sort({ positionId: 1 }).toArray(),
    cabinet
  );
  assert.deepEqual(await processTerenaPresidentialTransition(db, now, 52), {
    certified: 0,
    assumed: 0,
  });
  assert.equal(await nppsCollection(db).countDocuments(), 539);
  assert.equal(await db.collection("characters").countDocuments(), 0);
  console.log(
    JSON.stringify({
      fixture: db.databaseName,
      generalSuccession: "native Speaker appointment; no fabricated election or candidacy",
      dutySuspension: "Speaker and Assembly duties denied; rows retained",
      restoration: "native regular assumption restores Speaker and mandate",
      rollback: "appointment and restoration passed",
      concurrency: "one successful resignation",
      replay: "passed",
      cabinetPreserved: cabinet.length,
      completeWorldTurns: "not executed",
      fixtureClockInputs: [29, 49, 52],
      electionInput: "hypothetical ranked ballots for isolated assumption fixture only",
      ordinaryPlayerAdmission: "closed",
    })
  );
}
// Native host imports can retain timers after the isolated database clients close.
main().then(
  () => process.stdout.write("", () => process.exit(0)),
  (error) =>
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`, () =>
      process.exit(1)
    )
);
