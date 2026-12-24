import { MongoClient } from "mongodb";
import {
  ensureTerenaConstitutionalCourt,
  getTerenaCourtReadModel,
} from "@/lib/countries/ter/judicial";
import { processTerenaAssemblyLeadershipLifecycle } from "@/lib/countries/ter/legislature/leadership/host";
import { syncTerenaCommittees } from "@/lib/countries/ter/legislature/committees/host";
import { TERENA_COMMITTEE_IDS } from "@/lib/countries/ter/legislature/committees/rules";
import { readTerenaAssemblyLeadership } from "@/lib/countries/ter/legislature/leadership/read";
import { readTerenaOfficeSummary } from "@/lib/admin/terenaOfficeSummary";

const args = new Map(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith("--"))
    .map((arg) => {
      const [key, ...value] = arg.replace(/^--/, "").split("=");
      return [key, value.join("=") || "true"] as const;
    })
);

const MONGO_BASE = args.get("mongo-base") ?? "mongodb://127.0.0.1:27018";
const MAX_SIMULATED_TURNS = 16;
const DAY_MS = 86_400_000;

function fail(message: string): never {
  throw new Error(message);
}

async function main(): Promise<void> {
  const database = args.get("database");
  if (!database || !/^lorsain-2-dev-terena-owner-test-[a-z0-9-]+$/.test(database)) {
    fail(
      "Supply --database=lorsain-2-dev-terena-owner-test-<suffix> for the disposable owner world."
    );
  }
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(MONGO_BASE)) {
    fail("Institution fixture only connects to a local MongoDB.");
  }
  const apply = args.get("apply") === "true";
  const client = new MongoClient(`${MONGO_BASE}/?replicaSet=rs0`, {
    serverSelectionTimeoutMS: 6000,
  });
  try {
    await client.connect();
    const hello = await client.db("admin").command({ hello: 1 });
    if (hello.setName !== "rs0" || hello.isWritablePrimary !== true) {
      fail("Institution fixture requires the local writable rs0 primary.");
    }
    const db = client.db(database);
    const state = await db.collection("gameState").findOne({ _id: "current" as never });
    if (!state) fail(`Database ${database} has no gameState document.`);
    if (state.preset !== "2028-default")
      fail("Institution fixture only targets the native Terena 2028 world.");
    if (state.isProcessing === true)
      fail("World turn processing is active; wait before applying fixtures.");
    if (state.resetAdmissionId != null) fail("A reset or backup holds world admission.");
    if (state.isActive === true) fail("Pause the world before applying institutional fixtures.");

    const currentTurn =
      typeof state.currentTurn === "number" && Number.isSafeInteger(state.currentTurn)
        ? Math.max(1, state.currentTurn)
        : 1;
    const [courtBefore, leadershipBefore, summaryBefore] = await Promise.all([
      getTerenaCourtReadModel(db),
      readTerenaAssemblyLeadership(db, { currentTurn, viewerCharacterId: null }),
      readTerenaOfficeSummary(db, currentTurn),
    ]);
    const missingOffices = leadershipBefore.parties.flatMap((party) => {
      const offices: string[] = [];
      if (!party.floorLeader) offices.push(`${party.partyName}: Floor Leader`);
      if (!party.whip) offices.push(`${party.partyName}: Whip`);
      return offices;
    });
    const activeContests = leadershipBefore.parties.reduce(
      (total, party) => total + party.contests.length,
      0
    );
    console.log(
      JSON.stringify(
        {
          database,
          apply,
          currentTurn,
          before: {
            courtSeated: courtBefore.seats.filter((seat) => seat.occupied).length,
            courtVacancies: courtBefore.vacancies,
            assemblySeatsFilled: summaryBefore.assembly.seatsFilled,
            floorLeaders: summaryBefore.assembly.floorLeaders.length,
            whips: summaryBefore.assembly.whips.length,
            missingOffices,
            activeContests,
          },
        },
        null,
        2
      )
    );
    if (!apply) {
      console.log(
        "Dry run: no writes. Re-run with --apply to seat missing canonical justices and run the normal leadership lifecycle until every represented party holds both offices."
      );
      return;
    }

    const now = new Date();
    const court = await ensureTerenaConstitutionalCourt(db, now);
    const lifecycleTurns: Array<{
      turn: number;
      canonicalTermsCreated: number;
      termsCreated: number;
      electionsOpened: number;
      electionsCompleted: number;
      npcNominations: number;
      npcBallots: number;
    }> = [];
    let complete = false;
    for (let offset = 0; offset < MAX_SIMULATED_TURNS; offset += 1) {
      const turn = currentTurn + offset;
      const result = await processTerenaAssemblyLeadershipLifecycle(db, {
        now: new Date(now.getTime() + offset * DAY_MS),
        currentTurn: turn,
      });
      lifecycleTurns.push({
        turn,
        canonicalTermsCreated: result.canonicalTermsCreated,
        termsCreated: result.termsCreated,
        electionsOpened: result.electionsOpened,
        electionsCompleted: result.electionsCompleted,
        npcNominations: result.npcNominations,
        npcBallots: result.npcBallots,
      });
      const model = await readTerenaAssemblyLeadership(db, {
        currentTurn: turn,
        viewerCharacterId: null,
      });
      complete =
        model.parties.length > 0 &&
        model.parties.every(
          (party) =>
            party.floorLeader !== null && party.whip !== null && party.contests.length === 0
        );
      if (complete) break;
    }
    if (!complete) {
      fail(`Leadership lifecycle did not complete within ${MAX_SIMULATED_TURNS} simulated turns.`);
    }
    const committees = await syncTerenaCommittees(db, { now, currentTurn });

    const [
      courtAfter,
      leadershipAfter,
      summaryAfter,
      termsActive,
      electionsActive,
      committeesReady,
    ] = await Promise.all([
      getTerenaCourtReadModel(db),
      readTerenaAssemblyLeadership(db, { currentTurn, viewerCharacterId: null }),
      readTerenaOfficeSummary(db, currentTurn),
      db
        .collection("terenaAssemblyLeadershipTerms")
        .countDocuments({ countryId: "TER", endedTurn: null }),
      db
        .collection("terenaAssemblyLeadershipElections")
        .countDocuments({ countryId: "TER", status: { $in: ["nominating", "voting"] } }),
      db
        .collection("terenaAssemblyCommittees")
        .countDocuments({ _id: { $in: [...TERENA_COMMITTEE_IDS] } as never }),
    ]);
    const seatedCount = courtAfter.seats.filter((seat) => seat.occupied).length;
    const unseatedParties = leadershipAfter.parties
      .filter((party) => !party.floorLeader || !party.whip || party.contests.length > 0)
      .map((party) => party.partyName);
    if (seatedCount !== courtAfter.seats.length) {
      fail(`Court fixture incomplete: ${seatedCount}/${courtAfter.seats.length} seated.`);
    }
    if (unseatedParties.length > 0 || electionsActive > 0) {
      fail(
        `Leadership fixture incomplete. Missing offices for: ${unseatedParties.join(", ") || "none"}; active contests: ${electionsActive}.`
      );
    }
    if (committeesReady !== TERENA_COMMITTEE_IDS.length) {
      fail(
        `Committee fixture incomplete: ${committeesReady}/${TERENA_COMMITTEE_IDS.length} records.`
      );
    }
    const stateAfter = await db.collection("gameState").findOne({ _id: "current" as never });
    if (
      stateAfter?.currentTurn !== state.currentTurn ||
      stateAfter?.isActive !== state.isActive ||
      stateAfter?.updatedAt?.toString() !== state.updatedAt?.toString()
    ) {
      fail("Fixture must not change the world clock, activity or gameState updatedAt.");
    }
    console.log(
      JSON.stringify(
        {
          applied: true,
          courtInserted: court.inserted,
          lifecycleTurns,
          after: {
            committees: committees.committees,
            committeesChanged: committees.changed,
            courtSeated: seatedCount,
            courtVacancies: courtAfter.vacancies,
            assemblySeatsFilled: summaryAfter.assembly.seatsFilled,
            floorLeaders: summaryAfter.assembly.floorLeaders,
            whips: summaryAfter.assembly.whips,
            leadershipTermsActive: termsActive,
            leadershipElectionsActive: electionsActive,
          },
          worldClockUnchanged: true,
        },
        null,
        2
      )
    );
  } finally {
    await client.close();
  }
}

main().then(
  () => process.exit(0),
  (error) =>
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`, () =>
      process.exit(1)
    )
);
