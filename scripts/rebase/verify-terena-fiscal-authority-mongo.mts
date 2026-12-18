import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { MongoClient, ObjectId, type Db } from "mongodb";
import type { GameState } from "../../src/lib/db/types/gameState";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

async function main() {
  const [arg, ...extra] = process.argv.slice(2);
  const database = arg?.replace(/^--database=/, "");
  assert.match(arg ?? "", /^--database=lorsain-2-dev-terena-processing-[a-z0-9-]+$/);
  assert.equal(extra.length, 0);
  process.env.MONGODB_URI = localMongoTarget(database!);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.NEXT_PUBLIC_BASE_URL = "http://127.0.0.1:3010";
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  process.env.NEXT_TELEMETRY_DISABLED = "1";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    process.env[key] = randomBytes(32).toString("hex");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (resource, init) => {
    const url = new URL(
      typeof resource === "string"
        ? resource
        : resource instanceof URL
          ? resource.href
          : resource.url
    );
    if (!["127.0.0.1", "localhost"].includes(url.hostname))
      throw new Error("External requests disabled for isolated verification");
    return originalFetch(resource, init);
  };
  const client = new MongoClient(localMongoTarget(database!), { serverSelectionTimeoutMS: 5000 });
  const report: Record<string, unknown> = {
    database,
    sourceRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    fixtureOnly: true,
    completeNativeTurnAcceptance: false,
  };
  try {
    await client.connect();
    assertLocalReplicaPrimary(await client.db("admin").command({ hello: 1 }));
    const db = client.db();
    assert.equal(
      (await db.listCollections().toArray()).length,
      0,
      "Existing targets are never reset"
    );
    const { bootstrapGameWorld, seedTerenaInstitutionalLiquidity } =
      await import("../../src/lib/admin/bootstrapGameWorld");
    const { withSessionDb } = await import("../../src/lib/db/sessionDb");
    const { seedTerenaRegionalOrganizations } =
      await import("../../src/lib/countries/ter/seedRegionalOrganizations");
    const { spendTerenaAppropriation } = await import("../../src/lib/appropriations/service");
    const { processTerenaFiscalReceipts } =
      await import("../../src/lib/countries/ter/collectBackgroundTax");
    const { executePresidentialBillAction } = await import("../../src/lib/presidentialBillAction");
    const { createProducerWallets, producerWalletId } =
      await import("../../src/lib/turn/corporation/producerMarketPhase");
    const { snapshotMoneySupply } = await import("../../src/lib/moneySupply/snapshot");
    const { buildCountryReadinessReport } =
      await import("../../src/lib/admin/countryReadinessReport");
    await bootstrapGameWorld({
      db,
      preset: "2028-default",
      qualification: "isolated-development",
      developmentTarget: { databaseName: database! },
      log: (message) => {
        if (!message.includes("✓")) console.log(message);
      },
    });
    const gs = await db.collection("gameState").findOne({ _id: "current" } as never);
    assert.equal(gs!.currentTurn, 1);
    assert.equal(await processTerenaFiscalReceipts(db, 1, gs as unknown as GameState), null);
    assert.equal(await db.collection("statePartyOrg").countDocuments({ countryId: "TER" }), 126);
    assert.equal(
      await db.collection("stateRegistrationPool").countDocuments({ countryId: "TER" }),
      21
    );
    const partyBefore = await db
      .collection("politicalParties")
      .find({ countryId: "TER" })
      .toArray();
    const peopleBefore = await db
      .collection("npps")
      .find({ countryId: "TER" }, { projection: { party: 1, homeState: 1, politicalInfluence: 1 } })
      .toArray();
    const regionalRows = await db.collection("statePartyOrg").find({ countryId: "TER" }).toArray();
    const pools = await db.collection("stateRegistrationPool").find({ countryId: "TER" }).toArray();
    for (const pool of pools) {
      const total =
        regionalRows
          .filter((row) => row.stateId === pool.stateId)
          .reduce((sum, row) => sum + row.registration, 0) +
        pool.independent +
        pool.unregistered;
      assert.ok(Math.abs(total - 100) < 1e-8);
    }
    assert.equal(
      regionalRows.reduce((sum, row) => sum + row.treasury, 0),
      0
    );
    assert.equal((await seedTerenaRegionalOrganizations(db, new Date())).inserted, 0);
    assert.deepEqual(
      await db.collection("politicalParties").find({ countryId: "TER" }).toArray(),
      partyBefore
    );
    assert.deepEqual(
      await db
        .collection("npps")
        .find(
          { countryId: "TER" },
          { projection: { party: 1, homeState: 1, politicalInfluence: 1 } }
        )
        .toArray(),
      peopleBefore
    );
    report.organizations = {
      rows: 126,
      pools: 21,
      registrationReconciled: true,
      partyAndNpcResourcesPreserved: true,
    };
    await snapshotMoneySupply(db, 1);
    const beforeMoney = await db
      .collection("moneySupplySnapshots")
      .findOne({ _id: "1:TRN" } as never);
    const allocationAttempts = await Promise.allSettled([
      seedTerenaInstitutionalLiquidity(db, database!),
      seedTerenaInstitutionalLiquidity(db, database!),
    ]);
    assert.equal(
      allocationAttempts.filter(
        (row) => row.status === "fulfilled" && row.value.status === "applied"
      ).length,
      1
    );
    const allocation = { status: "applied", amount: 369_900_000_000 };
    assert.equal((await seedTerenaInstitutionalLiquidity(db, database!)).status, "replayed");
    await snapshotMoneySupply(db, 1);
    const afterMoney = await db
      .collection("moneySupplySnapshots")
      .findOne({ _id: "1:TRN" } as never);
    assert.equal(afterMoney!.m2, beforeMoney!.m2);
    const dealer = await db.collection("bondMarketPools").findOne({ _id: "TRN" } as never);
    assert.equal(dealer!.cashLocal, 369_900_000_000);
    assert.equal(dealer!.lifetime.openingAllocationIn, 369_900_000_000);
    assert.equal(await db.collection("bonds").countDocuments({ countryId: "TER" }), 64);
    report.institutionalFunding = {
      ...allocation,
      nativeM2Before: beforeMoney!.m2,
      nativeM2After: afterMoney!.m2,
      openingInstrumentCount: 64,
    };
    const ministers = await db.collection("cabinetMembers").find({ countryId: "TER" }).toArray();
    const president = await db
      .collection("electedOfficials")
      .findOne({ countryId: "TER", officeType: "president" });
    const actor = (positionId: string) =>
      ministers.find((row) => row.positionId === positionId)!.nppId.toHexString();
    const scope = { kind: "publicBuyer" as const, countryId: "TER", currency: "TRN" as const };
    await createProducerWallets(db, gs!.worldEpochId, [scope]);
    const wallet = producerWalletId(gs!.worldEpochId, scope);
    const base = {
      turn: 1,
      operationId: "health-invoice",
      purpose: "healthcare" as const,
      positionId: "minister_of_health",
      amount: 1000,
      essential: true,
      newProject: false,
      recipient: { kind: "publicBuyer" as const, accountId: wallet },
      actorKind: "npp" as const,
      actorId: actor("minister_of_health"),
    };
    const budget = () => db.collection("federalBudget").findOne({ _id: "TER" } as never);
    const beforeUnauthorized = await budget();
    await assert.rejects(spendTerenaAppropriation(db, base), /not an enacted cash appropriation/);
    assert.deepEqual(await budget(), beforeUnauthorized);
    await db.collection("gameState").updateOne({ _id: "current" } as never, {
      $set: { appropriationsEnabled: true, appropriationsStartTurn: 1 },
    });
    const enactFixture = async (
      title: string,
      lines: { programId: string; percent: number }[],
      target: Db = db,
      kind: "annual" | "continuation" = "annual",
      periodStart = 1
    ) => {
      const id = new ObjectId();
      const now = new Date();
      await target.collection("bills").insertOne({
        _id: id,
        countryId: "TER",
        stateId: "ter_national",
        title,
        summary: "Explicit hypothetical fiscal fixture, not an opening historical enactment",
        category: "appropriations",
        status: "enrolled",
        originChamber: "terAssembly",
        currentChamber: "terAssembly",
        sponsorId: null,
        sponsorNppId: president!.nppId,
        sponsorName: president!.characterName,
        sponsorParty: president!.party,
        coSponsors: [],
        votes: {},
        votesFor: 420,
        votesAgainst: 0,
        votesAbstain: 0,
        supplyPlan: { kind, periodStart, lines, terenaCashPolicy: "TER-DEV-FISCAL-1" },
        proposedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      const result = await executePresidentialBillAction(
        target,
        id,
        president!.nppId,
        "sign",
        undefined,
        "npp"
      );
      assert.equal(result.success, true, result.error ?? "Native assent failed");
      return id.toHexString();
    };
    const billId = await enactFixture("Synthetic approved primary-services appropriation", []);
    const pay = await Promise.allSettled([
      spendTerenaAppropriation(db, base),
      spendTerenaAppropriation(db, base),
    ]);
    assert.equal(
      pay.filter((row) => row.status === "fulfilled" && row.value.status === "applied").length,
      1
    );
    assert.equal((await spendTerenaAppropriation(db, base)).status, "replayed");
    assert.equal((await budget())!.legislativeSupply.cashSpentByPeriod[1].healthcare, 1000);
    await assert.rejects(spendTerenaAppropriation(db, { ...base, amount: 2000 }), /another/);
    const beforeRollback = await budget();
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        await spendTerenaAppropriation(tx, { ...base, operationId: "rollback-invoice" });
        throw new Error("deliberate transaction rollback");
      }),
      /deliberate/
    );
    assert.deepEqual(await budget(), beforeRollback);
    await assert.rejects(
      spendTerenaAppropriation(db, {
        ...base,
        operationId: "wrong-ministry",
        positionId: "minister_of_finance",
        actorId: actor("minister_of_finance"),
      }),
      /does not control/
    );
    await assert.rejects(
      spendTerenaAppropriation(db, {
        ...base,
        operationId: "unfunded-invoice",
        amount: 100_000_000_000,
      }),
      /Insufficient/
    );
    const collected = await processTerenaFiscalReceipts(db, 1, gs as unknown as GameState);
    assert(collected);
    assert.equal(collected.amount, 22_950_000_000);
    assert.equal(
      (await processTerenaFiscalReceipts(db, 1, gs as unknown as GameState))?.status,
      "replayed"
    );
    const amendment = await enactFixture("Synthetic shared infrastructure ceiling amendment", [
      { programId: "infrastructure", percent: 1 },
    ]);
    const shared = await Promise.allSettled(
      ["minister_of_transport", "minister_of_energy"].map((positionId) =>
        spendTerenaAppropriation(db, {
          ...base,
          purpose: "infrastructure",
          amount: 700_000_000,
          positionId,
          actorId: actor(positionId),
          operationId: positionId,
        })
      )
    );
    assert.equal(shared.filter((row) => row.status === "fulfilled").length, 1);
    assert.equal(
      (await budget())!.legislativeSupply.cashSpentByPeriod[1].infrastructure,
      700_000_000
    );
    assert.equal(
      (await db.collection("producerEconomyAccounts").findOne({ _id: wallet } as never))!.cash,
      700_001_000
    );
    const amended = await budget();
    await assert.rejects(
      enactFixture("Synthetic forbidden erasure of consumed authority", [
        { programId: "infrastructure", percent: 0 },
      ]),
      /consumed authority/
    );
    assert.deepEqual(await budget(), amended);
    const beforeContinuingWallet = await db
      .collection("producerEconomyAccounts")
      .findOne({ _id: wallet } as never);
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        // Future supply is enacted before its first funded turn.
        await tx
          .collection("gameState")
          .updateOne({ _id: "current" } as never, { $set: { currentTurn: 39 } });
        await enactFixture(
          "Synthetic essential continuing-supply instrument",
          [],
          tx,
          "continuation",
          40
        );
        const continuing = await tx.collection("federalBudget").findOne({ _id: "TER" } as never);
        const law = continuing!.legislativeSupply.terenaCashLaws.at(-1);
        assert.equal(law.originalBillId, amendment);
        assert.equal(law.periodStart, 1);
        assert.equal(law.through, 43);
        assert.equal(law.effectiveTurn, 40);
        await tx
          .collection("gameState")
          .updateOne({ _id: "current" } as never, { $set: { currentTurn: 40 } });
        const request = {
          ...base,
          turn: 40,
          purpose: "infrastructure" as const,
          positionId: "minister_of_transport",
          actorId: actor("minister_of_transport"),
          amount: 20_000_000,
        };
        await assert.rejects(
          spendTerenaAppropriation(tx, {
            ...request,
            operationId: "nonessential-continuation",
            essential: false,
          }),
          /essential/
        );
        await assert.rejects(
          spendTerenaAppropriation(tx, {
            ...request,
            operationId: "new-project-continuation",
            newProject: true,
          }),
          /existing essential/
        );
        await spendTerenaAppropriation(tx, { ...request, operationId: "essential-continuation" });
        await assert.rejects(
          spendTerenaAppropriation(tx, {
            ...request,
            operationId: "continuation-ceiling",
            amount: 1_000_000,
          }),
          /exhausted/
        );
        throw new Error("rollback-after-continuation");
      }),
      /rollback-after-continuation/
    );
    assert.deepEqual(await budget(), amended);
    assert.deepEqual(
      await db.collection("producerEconomyAccounts").findOne({ _id: wallet } as never),
      beforeContinuingWallet
    );
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        await tx
          .collection("gameState")
          .updateOne({ _id: "current" } as never, { $set: { currentTurn: 7 } });
        await tx
          .collection("statePartyOrg")
          .updateOne(
            { _id: regionalRows[0]._id },
            { $set: { heroImageUrl: "/fixture-preserved.svg" } }
          );
        assert.equal((await seedTerenaRegionalOrganizations(tx, new Date())).inserted, 0);
        assert.equal(
          (await tx.collection("statePartyOrg").findOne({ _id: regionalRows[0]._id }))!
            .heroImageUrl,
          "/fixture-preserved.svg"
        );
        throw new Error("rollback-after-played-replay");
      }),
      /rollback-after-played-replay/
    );
    report.cashAuthority = {
      billId,
      actualNativePresidentialAssent: true,
      hypotheticalAssemblyInputs: true,
      treasuryDebitAndRecipientCredit: 700_001_000,
      taxCollected: collected.amount,
      unauthorizedAndUnfundedRefused: true,
      concurrentSharedCeilingSingleWinner: true,
      rollback: true,
      replay: true,
      consumedAuthorityPreservedByAmendment: true,
      continuingSupplyNativeEnactmentAndLimitsVerifiedWithinRolledBackTransaction: true,
      playedOrganizationReplayVerifiedWithinRolledBackTransaction: true,
    };
    report.readiness = await buildCountryReadinessReport(db, "TER", "2028-default");
    report.endingTurn = (await db
      .collection("gameState")
      .findOne({ _id: "current" } as never))!.currentTurn;
    assert.equal(report.endingTurn, 1);
    assert.equal(await db.collection("characters").countDocuments(), 0);
    const path = `.cache/${database}-fiscal-authority.json`;
    writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify({ path, accepted: true, fixtureOnly: true }));
  } finally {
    await client.close();
  }
}
main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  }
);
