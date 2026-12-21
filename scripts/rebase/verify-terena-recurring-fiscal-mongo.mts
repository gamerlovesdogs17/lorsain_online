import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { MongoClient, ObjectId, type Db } from "mongodb";
import type { GameState } from "../../src/lib/db/types/gameState";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

async function main() {
  const [arg, ...extra] = process.argv.slice(2);
  assert.match(arg ?? "", /^--database=lorsain-2-dev-terena-processing-recurring-[a-z0-9-]+$/);
  assert.ok(extra.length === 0 || (extra.length === 1 && extra[0] === "--native-host"));
  const nativeHost = extra[0] === "--native-host";
  const database = arg!.slice("--database=".length);
  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.NEXT_PUBLIC_BASE_URL = "http://127.0.0.1:3010";
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  process.env.NEXT_TELEMETRY_DISABLED = "1";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    process.env[key] = randomBytes(32).toString("hex");
  globalThis.fetch = async () => {
    throw new Error("Network disabled in isolated fiscal fixture");
  };
  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    assertLocalReplicaPrimary(await client.db("admin").command({ hello: 1 }));
    const db = client.db();
    assert.equal(
      (await db.listCollections().toArray()).length,
      0,
      "Existing targets are never reset"
    );
    const { bootstrapGameWorld } = await import("../../src/lib/admin/bootstrapGameWorld");
    const { withSessionDb } = await import("../../src/lib/db/sessionDb");
    const { executePresidentialBillAction } = await import("../../src/lib/presidentialBillAction");
    const { createProducerWallets, producerWalletId } =
      await import("../../src/lib/turn/corporation/producerMarketPhase");
    const { fundTerenaMarket } = await import("../../src/lib/countries/ter/marketFiscalSettlement");
    const { returnTerenaMarketAdvance } =
      await import("../../src/lib/countries/ter/returnMarketFiscalAdvance");
    const { processTerenaFiscalReceipts } =
      await import("../../src/lib/countries/ter/collectBackgroundTax");
    const { processTerenaRecurringPrimary } =
      await import("../../src/lib/countries/ter/settleRecurringPrimary");
    await bootstrapGameWorld({
      db,
      preset: "2028-default",
      qualification: "isolated-development",
      developmentTarget: { databaseName: database },
      log: () => {},
    });
    const state = await db.collection<GameState>("gameState").findOne({ _id: "current" });
    assert.ok(state?.worldEpochId);
    const epoch = state.worldEpochId;
    const budget = () => db.collection("federalBudget").findOne({ _id: "TER" } as never);
    const bank = () => db.collection("centralBanks").findOne({ _id: "TER" } as never);
    const scopes = [
      { kind: "publicBuyer" as const, countryId: "TER", currency: "TRN" as const },
      { kind: "households" as const, countryId: "TER", currency: "TRN" as const },
    ];
    await createProducerWallets(db, epoch, scopes);
    const publicId = producerWalletId(epoch, scopes[0]);
    const householdId = producerWalletId(epoch, scopes[1]);
    const quote = await db.collection("exchangeRates").findOne({ _id: "TER" } as never);
    assert.ok(quote && quote.rate > 0);
    const request = {
      worldEpoch: epoch,
      turn: 1,
      localPerAnchor: quote.rate,
      rows: [
        {
          purpose: "healthcare" as const,
          walletId: publicId,
          walletKind: "publicBuyer" as const,
          amount: 200_000_000,
        },
        {
          purpose: "socialSecurity" as const,
          walletId: householdId,
          walletKind: "households" as const,
          amount: 100_000_000,
        },
      ],
    };
    assert.equal((await fundTerenaMarket(db, request)).funded, false);
    assert.equal(await processTerenaRecurringPrimary(db, 1, state), null);
    await db.collection("gameState").updateOne({ _id: "current" } as never, {
      $set: { appropriationsEnabled: true, appropriationsStartTurn: 1 },
    });
    const president = await db
      .collection("electedOfficials")
      .findOne({ countryId: "TER", officeType: "president" });
    assert.ok(president?.nppId);
    const billId = new ObjectId();
    const now = new Date();
    await db.collection("bills").insertOne({
      _id: billId,
      countryId: "TER",
      stateId: "ter_national",
      title: "Hypothetical fiscal settlement fixture",
      summary: "Synthetic Assembly outcome for financial verification only",
      category: "appropriations",
      status: "enrolled",
      originChamber: "terAssembly",
      currentChamber: "terAssembly",
      sponsorId: null,
      sponsorNppId: president.nppId,
      sponsorName: president.characterName,
      sponsorParty: president.party,
      coSponsors: [],
      votes: {},
      votesFor: 420,
      votesAgainst: 0,
      votesAbstain: 0,
      supplyPlan: {
        kind: "annual",
        periodStart: 1,
        lines: [],
        terenaCashPolicy: "TER-DEV-FISCAL-1",
      },
      proposedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    const assent = await executePresidentialBillAction(
      db,
      billId,
      president.nppId,
      "sign",
      undefined,
      "npp"
    );
    assert.equal(assent.success, true, assent.error ?? "Native assent failed");
    if (nativeHost) {
      await verifyNativeHost(db, state, database);
      return;
    }
    const openingBudget = await budget();
    const openingBank = await bank();
    await assert.rejects(processTerenaRecurringPrimary(db, 1, state), /completed market/);
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        await fundTerenaMarket(tx, request);
        throw new Error("Injected rollback");
      }),
      /Injected rollback/
    );
    assert.deepEqual(await budget(), openingBudget);
    assert.equal(
      await db.collection("bankMoneyMoves").countDocuments({ kind: "terena_market_advance" }),
      0
    );
    let shortfallRecorded = false;
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        const shortfall = await fundTerenaMarket(tx, {
          ...request,
          rows: [{ ...request.rows[0], amount: 100_000_000_000 }],
        });
        assert.equal(shortfall.funded, true);
        const shortfallBudget = await tx
          .collection("federalBudget")
          .findOne({ _id: "TER" } as never);
        assert.equal(shortfallBudget!.treasuryCashLocal, openingBudget!.treasuryCashLocal);
        const obligation = shortfallBudget!.legislativeSupply.terenaUnpaidObligations.find(
          (row: { turn: number; source?: string }) =>
            row.turn === 1 && row.source === "market_advance"
        );
        assert.ok(obligation);
        assert.equal(obligation.amount, 100_000_000_000);
        assert.equal(obligation.treasuryCash, openingBudget!.treasuryCashLocal);
        assert.equal(obligation.purposes.healthcare, 100_000_000_000);
        const advance = await tx
          .collection("bankMoneyMoves")
          .findOne({ _id: `terena-market-advance:${epoch}:1` } as never);
        assert.equal(advance!.status, "applied");
        assert.equal(advance!.event.meta.unfunded, true);
        assert.equal((advance!.legs ?? []).length, 0);
        const buyer = await tx
          .collection("producerEconomyAccounts")
          .findOne({ _id: publicId } as never);
        assert.equal(buyer!.cash, 0);
        shortfallRecorded = true;
        throw new Error("Injected shortfall rollback");
      }),
      /Injected shortfall rollback/
    );
    assert.equal(shortfallRecorded, true);
    assert.equal(
      await db
        .collection("bankMoneyMoves")
        .countDocuments({ _id: `terena-market-advance:${epoch}:1` } as never),
      0
    );
    const funded = await Promise.all([
      fundTerenaMarket(db, request),
      fundTerenaMarket(db, request),
    ]);
    assert.equal(funded.filter((row) => row.status === "applied").length, 1);
    assert.equal(
      (await budget())!.treasuryCashLocal,
      openingBudget!.treasuryCashLocal - 300_000_000
    );
    await assert.rejects(fundTerenaMarket(db, { ...request, rows: [] }), /replay/);
    const returned = {
      worldEpoch: epoch,
      turn: 1,
      localPerAnchor: quote.rate,
      rows: [{ purpose: "healthcare" as const, walletId: publicId, amount: 200_000_000 }],
    };
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        await returnTerenaMarketAdvance(tx, returned);
        throw new Error("Injected return rollback");
      }),
      /Injected return rollback/
    );
    assert.equal(
      (await budget())!.treasuryCashLocal,
      openingBudget!.treasuryCashLocal - 300_000_000
    );
    await Promise.all([
      returnTerenaMarketAdvance(db, returned),
      returnTerenaMarketAdvance(db, returned),
    ]);
    assert.equal((await budget())!.legislativeSupply.cashSpentByTurn[1].healthcare, 0);
    assert.equal(
      (await db.collection("producerEconomyAccounts").findOne({ _id: publicId } as never))!.cash,
      0
    );
    assert.equal(
      (await db.collection("producerEconomyAccounts").findOne({ _id: householdId } as never))!.cash,
      100_000_000
    );
    const tax = await processTerenaFiscalReceipts(db, 1, state);
    assert.ok(tax && tax.amount > 0);
    const beforePrimary = await budget();
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        await processTerenaRecurringPrimary(tx, 1, state);
        throw new Error("Injected primary rollback");
      }),
      /Injected primary rollback/
    );
    assert.deepEqual(await budget(), beforePrimary);
    const primary = await Promise.all([
      processTerenaRecurringPrimary(db, 1, state),
      processTerenaRecurringPrimary(db, 1, state),
    ]);
    assert.equal(primary.filter((row) => row?.status === "applied").length, 1);
    const totalPrimary = 1_114_560_000_000 / 48 - 200_000_000;
    const primaryAmount = totalPrimary - 100_000_000;
    assert.equal(primary[0]?.amount, primaryAmount);
    const closingBudget = await budget();
    const closingBank = await bank();
    const consumption = Object.values(
      closingBudget!.legislativeSupply.cashSpentByTurn[1]
    ) as number[];
    assert.equal(
      consumption.reduce((sum, amount) => sum + amount, 0),
      totalPrimary
    );
    assert.equal(
      closingBudget!.treasuryCashLocal,
      openingBudget!.treasuryCashLocal + tax.amount - totalPrimary
    );
    assert.equal(
      closingBank!.externalBroadMoney,
      openingBank!.externalBroadMoney - tax.amount + primaryAmount
    );
    assert.equal((await processTerenaRecurringPrimary(db, 1, state))?.status, "replayed");
    assert.equal(
      await db.collection("ledgerEntries").countDocuments({ emitSite: "terena/fundedFiscalCash" }),
      4
    );
    assert.equal(
      (await db.collection<GameState>("gameState").findOne({ _id: "current" }))!.currentTurn,
      1
    );
    const path = `.cache/${database}.json`;
    writeFileSync(
      path,
      JSON.stringify(
        {
          database,
          accepted: true,
          fixtureOnly: true,
          ordinaryEnactment: false,
          completeNativeTurnAcceptance: false,
          openingTreasury: openingBudget!.treasuryCashLocal,
          tax: tax.amount,
          householdTransfer: 100_000_000,
          publicAdvanceReturned: 200_000_000,
          backgroundPrimary: primaryAmount,
          totalPrimary,
          returnedProcurementRemainsUnspent: true,
          closingTreasury: closingBudget!.treasuryCashLocal,
          closingBackgroundMoney: closingBank!.externalBroadMoney,
          rollback: true,
          concurrentReplay: true,
        },
        null,
        2
      )
    );
    console.log(JSON.stringify({ path, accepted: true, fixtureOnly: true }));
  } finally {
    await client.close();
  }
}

async function verifyNativeHost(db: Db, state: GameState, database: string) {
  const { seedTerenaInstitutionalLiquidity } =
    await import("../../src/lib/admin/bootstrapGameWorld");
  const { terenaOpeningProcessingRefusal } =
    await import("../../src/lib/countries/ter/processingQualification");
  const { startTurnSystem, stopTurnSystem, processTurn } = await import("../../src/lib/turnSystem");
  const { drainDeferredTurnWork, deferredTurnWorkOutcome } =
    await import("../../src/lib/turn/deferredTurnWork");
  await seedTerenaInstitutionalLiquidity(db, database);
  await db.collection<GameState>("gameState").updateOne(
    { _id: "current", currentTurn: 1, isActive: false },
    {
      $set: {
        nppAutonomyLevel: "off",
        nppAutonomyEnabled: false,
        nppTurnoverEnabled: false,
        nppPartyRenewalEnabled: false,
        nppCorpStrategyEnabled: false,
        nppForeignPolicyMode: "off",
        appropriationsEnabled: true,
        appropriationsStartTurn: 1,
      },
    }
  );
  await db.collection("gameConfig").updateOne({ _id: "default" } as never, {
    $set: {
      simSandbox: true,
      producerMarketLiveFromTurn: 1,
      nppEconomyEnabled: false,
      producerDemandScaleRampStage: 2,
      producerDemandScaleRampConserveM2: true,
    },
  });
  await db
    .collection("systemSettings")
    .updateOne(
      { _id: "healthConfig" } as never,
      { $set: { integrityCheckCadenceTurns: 1 } },
      { upsert: true }
    );
  const opening = await db.collection<GameState>("gameState").findOne({ _id: "current" });
  assert.equal(
    await terenaOpeningProcessingRefusal(db, opening, { databaseName: database, expectedTurn: 1 }),
    null
  );
  const before = await db.collection("federalBudget").findOne({ countryId: "TER" });
  const phases: string[] = [];
  try {
    assert.equal((await startTurnSystem()).success, true);
    const result = await processTurn({
      developmentTarget: { databaseName: database, expectedTurn: 1 },
      onPhaseCompleted: async (phase) => {
        phases.push(phase.name);
        console.log(`PHASE ${phase.name}`);
      },
    });
    await drainDeferredTurnWork();
    console.log(JSON.stringify({ result, deferred: deferredTurnWorkOutcome() }));
    assert.equal(result.success, true, JSON.stringify(result));
    const ending = await db.collection<GameState>("gameState").findOne({ _id: "current" });
    assert.equal(ending!.currentTurn, 2);
    const fiscal = await db
      .collection("bankMoneyMoves")
      .find({
        _id: {
          $in: [
            `terena-market-advance:${state.worldEpochId}:2`,
            `terena-market-return:${state.worldEpochId}:2`,
            `terena-recurring-primary:${state.worldEpochId}:2`,
            `terena-background-tax:${state.worldEpochId}:2`,
          ],
        },
      } as never)
      .toArray();
    assert.equal(fiscal.length, 4);
    assert.ok(fiscal.every((row) => row.status === "applied"));
    const after = await db.collection("federalBudget").findOne({ countryId: "TER" });
    const health = await db
      .collection("gameHealthSnapshots")
      .findOne({ turn: 2 }, { sort: { timestamp: -1 } });
    assert.equal(health?.health?.qualification, "passing");
    assert.equal(health?.health?.warningCount, 0);
    const path = `.cache/${database}-native-host.json`;
    writeFileSync(
      path,
      JSON.stringify(
        {
          database,
          nativeHostFinancialFixtureAccepted: true,
          fixtureOnly: true,
          ordinaryEnactment: false,
          result,
          phases,
          deferred: deferredTurnWorkOutcome(),
          before,
          after,
          fiscal,
          health,
        },
        null,
        2
      )
    );
    console.log(JSON.stringify({ path, accepted: true, fixtureOnly: true }));
  } finally {
    await stopTurnSystem();
  }
}
main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  }
);
