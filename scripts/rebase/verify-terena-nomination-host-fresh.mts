import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { MongoClient } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

/**
 * Fresh isolated-world qualification of the automatic Terena NPC nomination
 * host, including the Regional League provincial and People's Movement member
 * branches. Never resets an existing database and never mutates a retained
 * checkpoint.
 */
async function main() {
  const arg = process.argv[2];
  const database = arg?.replace(/^--database=/, "");
  if (
    !arg?.startsWith("--database=") ||
    process.argv.length !== 3 ||
    !database ||
    !/^lorsain-2-dev-terena-processing-stage4host-[a-z0-9-]+$/.test(database)
  )
    throw new Error("Supply --database=lorsain-2-dev-terena-processing-stage4host-<fresh-id>");
  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    process.env[key] = randomBytes(32).toString("hex");
  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db();
    assertLocalReplicaPrimary(await db.admin().command({ hello: 1 }));
    assert.equal((await db.listCollections().toArray()).length, 0, "Existing data is never reset");
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    await gameStateCollection(db).insertOne({
      _id: "current",
      preset: "2028-default",
      startingYear: 2028,
      currentTurn: 0,
      currentYear: 2028,
      isActive: false,
      isProcessing: false,
      worldEpochId: database,
    } as never);
    const { seedTER } = await import("../../src/lib/admin/seed/seedTER");
    await seedTER(db, false, () => {}, "2028-default", {
      canonicalPopulation: true,
      isolatedPresidentialFacts: true,
    });
    const parties = await db
      .collection("politicalParties")
      .find({ countryId: "TER" })
      .project({ name: 1, sequentialId: 1, chairNppId: 1 })
      .toArray();
    const orgs = await db
      .collection("statePartyOrg")
      .find({ countryId: "TER", chairId: { $ne: null } })
      .project({ stateId: 1, partyId: 1, chairId: 1 })
      .toArray();
    const byParty = new Map<string, number>();
    for (const org of orgs) byParty.set(org.partyId, (byParty.get(org.partyId) ?? 0) + 1);
    const partySummary = parties.map((party) => ({
      name: party.name,
      sequentialId: party.sequentialId,
      chair: Boolean(party.chairNppId),
      provincialChairs: byParty.get(String(party.sequentialId)) ?? 0,
    }));
    const regional = partySummary.find((party) => party.name === "Regional League");
    const people = partySummary.find((party) => party.name.startsWith("People"));
    assert(
      regional && regional.chair && regional.provincialChairs > 0,
      "RL provincial custody missing"
    );
    assert(people && people.chair && people.provincialChairs > 0, "PM provincial custody missing");

    const now = new Date("2028-01-01T00:00:00Z");
    const { ensureTerenaPresidentialElection, processTerenaNpcNominationHost } =
      await import("../../src/lib/countries/ter/elections/presidentialElectionHost");
    await gameStateCollection(db).updateOne({ _id: "current" }, { $set: { currentTurn: 9 } });
    const scheduled = await ensureTerenaPresidentialElection(now, 10);
    assert.equal(scheduled.scheduled, 1, "fresh world must schedule the cycle 1 election");
    const filing = await processTerenaNpcNominationHost(now, 10);
    assert(filing.filingActions > 0, "filing host produced no native actions");
    const electionAfterFiling = await db
      .collection("elections")
      .findOne({ countryId: "TER", electionType: "president" });
    assert(electionAfterFiling);
    const candidateRows = await db
      .collection("electionCandidates")
      .find({ electionId: electionAfterFiling._id, countryId: "TER", status: "active" })
      .project({ party: 1, characterName: 1, terenaNomination: 1 })
      .toArray();
    const auths = Object.values(
      (electionAfterFiling.terenaNominationAuthorizations ?? {}) as Record<
        string,
        {
          canonicalPartyId?: string;
          delegateRoll?: { delegates?: unknown[] };
          frozenRoll?: { voters?: unknown[] };
          certification?: { nomineeIdentity?: string; count?: unknown };
          ballots?: Record<string, unknown>;
        }
      >
    );
    const rlAuth = auths.find((auth) => auth.canonicalPartyId === "PARTY_RL");
    const pmAuth = auths.find((auth) => auth.canonicalPartyId === "PARTY_PM");
    assert(rlAuth, "Regional League did not authorize a native contest");
    assert(pmAuth, "People's Movement did not authorize a native contest");
    assert(
      rlAuth.delegateRoll?.delegates?.length,
      "Regional League has no appointed provincial delegates"
    );
    const rlCandidate = candidateRows.find(
      (row) => row.terenaNomination?.canonicalPartyId === "PARTY_RL"
    );
    const pmCandidate = candidateRows.find(
      (row) => row.terenaNomination?.canonicalPartyId === "PARTY_PM"
    );
    assert(rlCandidate, "Regional League did not file a candidate");
    assert(pmCandidate, "People's Movement did not file a candidate");

    const certificate = await processTerenaNpcNominationHost(now, 35);
    assert(certificate.certificationActions > 0, "certification host produced no native actions");
    const electionAfterCert = await db
      .collection("elections")
      .findOne({ _id: electionAfterFiling._id });
    const certified = Object.values(
      (electionAfterCert?.terenaNominationAuthorizations ?? {}) as Record<
        string,
        {
          canonicalPartyId?: string;
          certification?: { nomineeIdentity?: string; count?: unknown };
          frozenRoll?: { voters?: unknown[] };
          ballots?: Record<string, unknown>;
        }
      >
    );
    const rlCert = certified.find((auth) => auth.canonicalPartyId === "PARTY_RL")?.certification;
    const pmCert = certified.find((auth) => auth.canonicalPartyId === "PARTY_PM")?.certification;
    assert(rlCert?.nomineeIdentity, "Regional League nominee was not certified");
    assert(pmCert?.nomineeIdentity, "People's Movement nominee was not certified");
    const report = {
      database,
      sourceRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
      freshWorld: true,
      partySummary,
      scheduled,
      filing,
      certificate,
      candidates: candidateRows.map((row) => ({
        party: row.party,
        name: row.characterName,
        canonicalPartyId: row.terenaNomination?.canonicalPartyId,
      })),
      regionalLeague: {
        delegates: rlAuth.delegateRoll?.delegates?.length ?? 0,
        nominee: rlCert.nomineeIdentity,
        count: rlCert.count,
      },
      peoplesMovement: {
        nominee: pmCert.nomineeIdentity,
        count: pmCert.count,
      },
      certifiedParties: certified
        .filter((auth) => auth.certification?.nomineeIdentity)
        .map((auth) => auth.canonicalPartyId),
    };
    writeFileSync(
      "docs/rebase/evidence/terena-nomination-host-fresh-20261220.json",
      JSON.stringify(report, null, 2) + "\n"
    );
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await client.close();
  }
}
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error instanceof Error ? error.stack : String(error));
    process.exit(1);
  });
