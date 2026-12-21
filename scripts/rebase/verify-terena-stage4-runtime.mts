import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { MongoClient } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

/**
 * Native-turn Stage 3.1 runtime acceptance on an isolated Internal Alpha world.
 * The target must already exist (for example, a copy of a staged alpha world),
 * must not be a preserved checkpoint, and is never reset by this script.
 */
async function main() {
  const [arg, ...extra] = process.argv.slice(2);
  const database = arg?.replace(/^--database=/, "");
  const throughArg = extra.find((value) => value.startsWith("--through-turn="));
  const throughTurn = Number(throughArg?.split("=")[1] ?? "13");
  const maxTurnsPerInvocation = Number(
    extra.find((value) => value.startsWith("--max-turns="))?.split("=")[1] ?? "120"
  );
  const reportPath =
    extra.find((value) => value.startsWith("--report="))?.replace(/^--report=/, "") ??
    `docs/rebase/evidence/terena-stage4-runtime-${database}.json`;
  const continuation = extra.includes("--continue");
  const assemblyOnly = extra.includes("--assembly-only");
  if (
    !arg?.startsWith("--database=") ||
    !database ||
    !/^lorsain-2-dev-terena-processing-internal-alpha-[a-z0-9-]+$/.test(database) ||
    database === "lorsain-2-dev-terena-processing-internal-alpha-20261220-s21" ||
    extra.some(
      (value) =>
        value !== throughArg &&
        value !== reportPath &&
        value !== "--continue" &&
        value !== "--assembly-only" &&
        !value.startsWith("--max-turns=") &&
        !value.startsWith("--report=")
    ) ||
    !Number.isSafeInteger(throughTurn) ||
    throughTurn < 4 ||
    throughTurn > 120 ||
    !Number.isSafeInteger(maxTurnsPerInvocation) ||
    maxTurnsPerInvocation < 1
  )
    throw new Error(
      "Supply --database=lorsain-2-dev-terena-processing-internal-alpha-<id> [--through-turn=N] [--max-turns=N] [--report=path]"
    );
  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    process.env[key] = randomBytes(32).toString("hex");
  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  const acceptedTurns: unknown[] = [];
  const preservedNames = [
    "lorsain-2-dev-terena-opening-20261216-b1",
    "lorsain-2-vacant-rc-20261214",
    "lorsain-2-dev-terena-processing-20261217-a9",
    "lorsain-2-dev-terena-processing-20261217-funded-c2",
    "lorsain-2-dev-terena-processing-recurring-20261218-e2",
    "lorsain-2-dev-terena-processing-internal-alpha-20261220-s21",
  ];
  try {
    await client.connect();
    assertLocalReplicaPrimary(await client.db("admin").command({ hello: 1 }));
    const db = client.db();
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { terenaInternalAlphaProcessingRefusal } =
      await import("../../src/lib/countries/ter/processingQualification");
    const { startTurnSystem, stopTurnSystem, processTurn } =
      await import("../../src/lib/turnSystem");
    const { drainDeferredTurnWork, pendingDeferredTurnWork, deferredTurnWorkOutcome } =
      await import("../../src/lib/turn/deferredTurnWork");
    const checkpoint = async (name: string) =>
      client
        .db(name)
        .collection("gameState")
        .findOne({ _id: "current" as never }, { projection: { currentTurn: 1, isActive: 1 } });
    const preservedBefore = await Promise.all(preservedNames.map(checkpoint));
    const until = async () => {
      await drainDeferredTurnWork();
      const deadline = Date.now() + 60_000;
      while (globalThis._ahdPostTurnScansRunning && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 100));
      assert.notEqual(globalThis._ahdPostTurnScansRunning, true, "Post-turn scans did not finish");
    };
    const snapshot = async () => {
      const [npps, characters, parties, relationships, caucuses, memberships] = await Promise.all([
        db
          .collection("npps")
          .find(
            { countryId: "TER", retiredAt: null },
            {
              projection: {
                actionPoints: 1,
                factionId: 1,
                politicalProfile: 1,
                party: 1,
              },
            }
          )
          .toArray(),
        db
          .collection("characters")
          .find(
            {},
            { projection: { name: 1, actions: 1, actionGrantLog: 1, party: 1, homeState: 1 } }
          )
          .toArray(),
        db
          .collection("politicalParties")
          .find({ countryId: "TER" }, { projection: { name: 1, chairId: 1, chairNppId: 1 } })
          .toArray(),
        db.collection("nppRelationships").find({}).toArray(),
        db
          .collection("caucuses")
          .find(
            { countryId: "TER" },
            { projection: { name: 1, partyId: 1, chairNppId: 1, influence: 1, memberCount: 1 } }
          )
          .toArray(),
        db.collection("caucusMemberships").countDocuments({}),
      ]);
      const activityKinds: Record<string, number> = {};
      let profiled = 0;
      let withMemories = 0;
      let withActivities = 0;
      let totalMemories = 0;
      const recentActivityActors = new Set<string>();
      for (const npp of npps) {
        const profile = npp.politicalProfile;
        if (profile?.version !== 1) continue;
        profiled++;
        const memories = profile.memories ?? [];
        const activities = profile.recentActivities ?? [];
        if (memories.length) withMemories++;
        if (activities.length) withActivities++;
        totalMemories += memories.length;
        for (const row of activities) {
          activityKinds[row.kind] = (activityKinds[row.kind] ?? 0) + 1;
          if (row.turn != null) recentActivityActors.add(`${npp._id}:${row.turn}:${row.kind}`);
        }
      }
      const nationalElections = await db
        .collection("nationalPartyElections")
        .find({ countryId: "TER" })
        .project({ partyId: 1, position: 1, status: 1, endTurn: 1, winnerId: 1 })
        .toArray();
      const caucusChairElections = await db
        .collection("caucusChairElections")
        .find({})
        .project({ caucusId: 1, status: 1, endTurn: 1, winnerId: 1 })
        .toArray();
      const commitments = relationships.flatMap((row) =>
        (row.commitments ?? []).map((commitment: Record<string, unknown>) => ({
          characterId: row.characterId,
          nppId: row.nppId,
          ...commitment,
        }))
      );
      const news = await db
        .collection("newsPosts")
        .countDocuments()
        .catch(() => 0);
      const assemblyRows = await db
        .collection("electedOfficials")
        .find(
          { countryId: "TER", officeType: "terAssembly" },
          {
            projection: {
              constituencyId: 1,
              characterId: 1,
              nppId: 1,
              seatsHeld: 1,
              terenaAssemblyVacancy: 1,
            },
          }
        )
        .toArray();
      const assemblyVacantRows = assemblyRows.filter(
        (row) => (row.seatsHeld ?? 1) <= 0 || (!row.characterId && !row.nppId)
      ).length;
      const specialElection = await db
        .collection("elections")
        .findOne({ countryId: "TER", electionType: "special_terAssembly", state: "C047" })
        .catch(() => null);
      const specialTally = specialElection
        ? await db
            .collection("electionVoteTallies")
            .findOne({ electionId: specialElection._id })
            .catch(() => null)
        : null;
      const specialCandidates = specialElection
        ? await db
            .collection("electionCandidates")
            .countDocuments({ electionId: specialElection._id })
            .catch(() => 0)
        : 0;
      const specialRow = assemblyRows.find(
        (row) =>
          row.constituencyId === "C047" &&
          row.terenaAssemblyVacancy &&
          (row.terenaAssemblyVacancy as Record<string, unknown>).receiptId ===
            (specialElection?.terenaAssemblyVacancy as Record<string, unknown> | undefined)
              ?.receiptId
      );
      const specialWinnerNppId = specialRow?.nppId ?? null;
      const specialWinnerHasOffice = specialWinnerNppId
        ? Boolean(
            await db
              .collection("npps")
              .findOne(
                { _id: specialWinnerNppId },
                { projection: { "currentOffice.type": 1, "currentOffice.constituencyId": 1 } }
              )
              .then((row) => row?.currentOffice?.type === "terAssembly")
              .catch(() => false)
          )
        : false;
      const chronicleCertified = await db
        .collection("newsPosts")
        .countDocuments({ title: "National Assembly results certified" })
        .catch(() => 0);
      return {
        assembly: {
          totalRows: assemblyRows.length,
          vacantRows: assemblyVacantRows,
          chronicleCertifiedPosts: chronicleCertified,
          specialElection: specialElection
            ? {
                id: String(specialElection._id),
                status: specialElection.status ?? null,
                candidates: specialCandidates,
                tallyFinalized: Boolean(specialTally?.finalized),
                certifiedSeats:
                  specialElection.terenaAssemblyMandate?.certification?.seatsFilled ?? 0,
                assumedTurn: specialElection.terenaAssemblyMandate?.assumedTurn ?? null,
                vacancyStatus:
                  (specialRow?.terenaAssemblyVacancy as Record<string, unknown> | undefined)
                    ?.status ?? null,
              }
            : null,
          specialOfficialFilled: Boolean(
            specialRow && (specialRow.characterId || specialRow.nppId)
          ),
          specialVacancyFilled:
            (specialRow?.terenaAssemblyVacancy as Record<string, unknown> | undefined)?.status ===
            "filled",
          specialWinnerHasOffice,
        },
        turn: (await gameStateCollection(db).findOne({ _id: "current" }))?.currentTurn,
        nppActionPoints: {
          total: npps.reduce((sum, row) => sum + (row.actionPoints ?? 0), 0),
          withPoints: npps.filter((row) => (row.actionPoints ?? 0) >= 1).length,
        },
        profiled,
        withMemories,
        withActivities,
        totalMemories,
        activityKinds,
        recentActivityEntries: recentActivityActors.size,
        factionMembers: npps.filter((row) => row.factionId != null).length,
        caucusMemberships: memberships,
        caucuses: caucuses.map((row) => ({
          name: row.name,
          chair: row.chairNppId ? String(row.chairNppId) : null,
          influence: row.influence,
          memberCount: row.memberCount,
        })),
        partyChairs: parties.map((row) => ({
          party: row.name,
          chair: row.chairId ? String(row.chairId) : null,
          chairNpp: row.chairNppId ? String(row.chairNppId) : null,
          authoritative: row.chairId
            ? `player:${String(row.chairId)}`
            : row.chairNppId
              ? `npp:${String(row.chairNppId)}`
              : null,
          ambiguous: Boolean(row.chairId && row.chairNppId),
        })),
        nationalElections: {
          total: nationalElections.length,
          voting: nationalElections.filter((row) => row.status === "voting").length,
          completed: nationalElections.filter((row) => row.status === "completed").length,
          withWinner: nationalElections.filter((row) => row.winnerId != null).length,
          winners: nationalElections
            .filter((row) => row.winnerId != null)
            .map((row) => ({
              partyId: row.partyId,
              position: row.position,
              winnerId: String(row.winnerId),
            })),
        },
        caucusChairElections: {
          total: caucusChairElections.length,
          completed: caucusChairElections.filter((row) => row.status === "completed").length,
          withWinner: caucusChairElections.filter((row) => row.winnerId != null).length,
        },
        commitments: {
          total: commitments.length,
          nppInitiated: commitments.filter((row) => row.initiatedBy === "npp").length,
          accepted: commitments.filter((row) => row.status === "accepted").length,
          offered: commitments.filter((row) => row.status === "offered").length,
          pending: commitments.filter((row) => row.status === "offered").length,
          fulfilled: commitments.filter((row) => row.status === "fulfilled").length,
          breached: commitments.filter((row) => row.status === "breached").length,
          withdrawn: commitments.filter((row) => row.status === "withdrawn").length,
        },
        relationships: relationships.map((row) => ({
          characterId: String(row.characterId),
          nppId: String(row.nppId),
          trustScore: row.trustScore ?? null,
          affinityScore: row.affinityScore ?? null,
          commitments: (row.commitments ?? []).map((commitment: Record<string, unknown>) => ({
            id: commitment.id,
            kind: commitment.kind,
            initiatedBy: commitment.initiatedBy ?? null,
            status: commitment.status,
            offeredTurn: commitment.offeredTurn,
            dueTurn: commitment.dueTurn,
            resolvedTurn: commitment.resolvedTurn ?? null,
          })),
        })),
        characters: characters.map((row) => ({
          id: String(row._id),
          name: row.name,
          party: row.party,
          actions: row.actions ?? 0,
          lastGrantTurn:
            row.actionGrantLog && row.actionGrantLog.length > 0
              ? (row.actionGrantLog[row.actionGrantLog.length - 1].turn ?? null)
              : null,
        })),
        characterActions: {
          total: characters.reduce((sum, row) => sum + (row.actions ?? 0), 0),
          withPoints: characters.filter((row) => (row.actions ?? 0) >= 1).length,
        },
        news,
      };
    };
    const state = await gameStateCollection(db).findOne({ _id: "current" });
    assert(state, "Target world is missing");
    assert.equal(state.isProcessing, false, "Target world must be paused after processing");
    if (continuation) {
      assert(
        state.currentTurn >= 3 && state.currentTurn < throughTurn,
        "Continuation target must be an existing isolated checkpoint before the target turn"
      );
    } else {
      assert.equal(state.currentTurn, 3, "Stage 4 runtime target starts at the staged T3 state");
    }
    const refusal = await terenaInternalAlphaProcessingRefusal(db, state, {
      databaseName: database,
      expectedTurn: state.currentTurn,
    });
    assert.equal(refusal, null, refusal ?? "Internal Alpha target must be qualified");
    const before = await snapshot();
    if (continuation) {
      assert(before.profiled > 0, "Continuation target must already carry NPC political profiles");
    } else {
      assert(before.profiled === 0, "Fresh staged profiles should start empty");
    }
    assert.equal(state.isActive, false);
    const started = await startTurnSystem();
    assert.equal(started.success, true, started.message);
    const deadline = Math.min(throughTurn, state.currentTurn + maxTurnsPerInvocation);
    const pause = stopTurnSystem;
    try {
      for (let expectedTurn = state.currentTurn; expectedTurn < deadline; expectedTurn++) {
        const deferredBefore = deferredTurnWorkOutcome();
        const startedAt = Date.now();
        const result = await processTurn();
        const durationMs = Date.now() - startedAt;
        await until();
        assert.equal(result.success, true, result.message);
        assert.equal(result.turn, expectedTurn + 1);
        assert.deepEqual(result.warnings, [], "Native warnings require review before acceptance");
        assert.equal(result.health?.qualification, "passing");
        assert.equal(pendingDeferredTurnWork(), 0);
        assert.equal(deferredTurnWorkOutcome().failed, deferredBefore.failed);
        const after = await snapshot();
        const logs = await db
          .collection("turnLogs")
          .find({ turn: after.turn })
          .project({ turn: 1, message: 1 })
          .toArray();
        acceptedTurns.push({
          turn: after.turn,
          durationMs,
          health: result.health,
          nppActionPoints: after.nppActionPoints,
          profiled: after.profiled,
          withMemories: after.withMemories,
          activityKinds: after.activityKinds,
          factionMembers: after.factionMembers,
          commitments: after.commitments,
          nationalElections: after.nationalElections,
          caucusChairElections: after.caucusChairElections,
          logs,
        });
        if (after.profiled > 0) assert(after.nppActionPoints.total >= 0);
        writeFileSync(
          reportPath,
          JSON.stringify(
            {
              database,
              scope: "Stage 3.1 native-turn runtime acceptance on isolated Internal Alpha clone",
              sourceRevision: execFileSync("git", ["rev-parse", "HEAD"], {
                encoding: "utf8",
              }).trim(),
              startedTurn: 3,
              before,
              acceptedTurns,
              latest: after,
            },
            null,
            2
          ) + "\n"
        );
        console.log(
          JSON.stringify({
            turn: after.turn,
            durationMs,
            profiled: after.profiled,
            withMemories: after.withMemories,
            activityKinds: after.activityKinds,
            factionMembers: after.factionMembers,
            commitments: after.commitments,
            npe: after.nationalElections,
            characterActions: after.characterActions,
            nppActionPoints: after.nppActionPoints,
          })
        );
      }
    } finally {
      await pause();
      await until();
    }
    // Ordinary player participation: accept the latest native NPC agreement offer.
    let playerResponse: {
      commitmentId: string;
      nppId: string;
      characterId: string;
      accepted: boolean;
    } | null = null;
    {
      const relationship = await db
        .collection("nppRelationships")
        .findOne({ totalAttempts: { $gte: 1 } });
      const offer = (relationship?.commitments ?? []).find(
        (row: Record<string, unknown>) => row.status === "offered" && row.initiatedBy === "npp"
      ) as Record<string, unknown> | undefined;
      if (relationship && offer) {
        const { respondNppCommitment } =
          await import("../../src/lib/npps/commands/interpersonalCommitments");
        const responded = await respondNppCommitment(db, {
          characterId: relationship.characterId,
          nppId: relationship.nppId,
          commitmentId: String(offer.id),
          accept: true,
          now: new Date(),
        });
        assert(responded.ok, responded.ok ? "" : `Player response failed: ${responded.error}`);
        playerResponse = {
          commitmentId: String(offer.id),
          nppId: String(relationship.nppId),
          characterId: String(relationship.characterId),
          accepted: true,
        };
      }
    }
    const after = await snapshot();
    const preservedAfter = await Promise.all(preservedNames.map(checkpoint));
    assert.deepEqual(preservedAfter, preservedBefore, "Preserved worlds must remain unchanged");
    assert.deepEqual(
      after.characters.map((row) => row.name).sort(),
      before.characters.map((row) => row.name).sort(),
      "Player characters remain present through autonomous turns"
    );
    assert(
      after.nppActionPoints.total > 0,
      "NPP action points must refill while NPP economy is off"
    );
    assert(
      after.characterActions.total > before.characterActions.total,
      "Player character action points must replenish each turn"
    );
    assert(
      after.partyChairs.every((row) => !row.ambiguous),
      "Party chair custody must be unambiguous after autonomous activity"
    );
    assert(after.profiled > 0, "NPC political profiles were not persisted");
    assert(after.withMemories > 0, "NPC political memories were not persisted");
    assert(
      Object.keys(after.activityKinds).some((kind) =>
        ["faction_join", "faction_switch", "faction_organizing", "policy_advocacy"].includes(kind)
      ),
      "No faction or policy activity was recorded"
    );
    if (!assemblyOnly) {
      const nppOffers = after.commitments.nppInitiated;
      assert(
        nppOffers > before.commitments.nppInitiated,
        "No proactive NPC commitment was offered"
      );
      assert(
        after.commitments.fulfilled > before.commitments.fulfilled,
        "No accepted commitment was fulfilled through a native receipt"
      );
      assert(playerResponse, "No proactive NPC commitment was available for player response");
      assert(
        after.relationships.some((row) =>
          row.commitments.some(
            (commitment: { id?: unknown; status?: unknown }) =>
              commitment.id === playerResponse!.commitmentId && commitment.status === "accepted"
          )
        ),
        "Player acceptance of the NPC agreement was not recorded"
      );
    }
    if (after.assembly.totalRows > 0) {
      assert.equal(after.assembly.totalRows, 420, "Assembly roster must retain 420 seat rows");
      assert.equal(after.assembly.vacantRows, 0, "Assembly roster must have no vacant seat rows");
    }
    if (after.assembly.specialElection && after.assembly.specialElection.status === "completed") {
      assert(
        after.assembly.specialElection.certifiedSeats === 1,
        "The special remainder-term election must certify one winner"
      );
      assert(
        after.assembly.specialOfficialFilled,
        "The special winner must occupy the district mandate"
      );
      assert(
        after.assembly.specialVacancyFilled,
        "The special election must mark the vacancy filled"
      );
      assert(
        after.assembly.specialWinnerHasOffice,
        "The special winner profile must carry the Assembly office"
      );
    }
    if ((after.turn ?? 0) >= 74) {
      assert(
        after.nationalElections.completed >= 6 && after.nationalElections.withWinner >= 6,
        "Internal leadership contests did not complete with winners"
      );
    }
    const summary = {
      database,
      sourceRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
      scope: assemblyOnly
        ? "Stage 4.2 Assembly lifecycle continuation on an isolated Internal Alpha checkpoint clone"
        : continuation
          ? "Stage 4.1 continued native-turn runtime acceptance on an isolated Internal Alpha checkpoint clone"
          : "Stage 3.1 native-turn runtime acceptance on isolated Internal Alpha clone",
      startedTurn: state.currentTurn,
      reachedTurn: after.turn,
      turnsAccepted: acceptedTurns.length,
      runtimeDigest: createHash("sha256")
        .update(JSON.stringify({ before, acceptedTurns, latest: after }))
        .digest("hex"),
      preservedWorldsUnchanged: true,
      playerParticipation: playerResponse,
      before,
      after,
      acceptedTurns,
      limitations: [
        after.nationalElections.completed === 0
          ? "The staged leadership elections close on turn 74; this pass observes autonomous activity through the configured bound before they resolve."
          : "Leadership election results are recorded by the native national and caucus election phases; the T97 fiscal maturity blocker belongs to the separate long-running economic world and is untouched here.",
      ],
    };
    writeFileSync(reportPath, JSON.stringify(summary, null, 2) + "\n");
    console.log(
      JSON.stringify({
        database,
        reachedTurn: after.turn,
        turns: acceptedTurns.length,
        report: reportPath,
      })
    );
  } finally {
    await client.close();
    const pending = (globalThis as { _mongoClientPromise?: Promise<{ close(): Promise<void> }> })
      ._mongoClientPromise;
    (globalThis as { _mongoClientPromise?: unknown })._mongoClientPromise = undefined;
    await (await pending?.catch(() => null))?.close();
  }
}
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error instanceof Error ? error.stack : String(error));
    process.exit(1);
  });
