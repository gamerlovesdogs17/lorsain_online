import assert from "node:assert/strict";
import { MongoClient } from "mongodb";
import type { ProducerWalletScope } from "../../src/lib/turn/corporation/producerMarketPhase";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

async function main() {
  const [arg, ...extra] = process.argv.slice(2);
  const database = arg?.replace(/^--database=/, "");
  if (
    !arg?.startsWith("--database=") ||
    extra.length ||
    !database ||
    !/^lorsain-2-test-terena-production-[a-z0-9-]+$/.test(database)
  )
    throw new Error("Supply a fresh --database=lorsain-2-test-terena-production-<id>");
  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db();
    assertLocalReplicaPrimary(await db.admin().command({ hello: 1 }));
    assert.equal((await db.listCollections().toArray()).length, 0, "Existing data is never reset");
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { gameConfigCollection } = await import("../../src/lib/db/repositories/gameConfig");
    const { federalBudgetCollection } = await import("../../src/lib/db/repositories/federalBudget");
    const { corporationsCollection } = await import("../../src/lib/db/repositories/corporations");
    const { corporateSectorsCollection } =
      await import("../../src/lib/db/repositories/corporateSectors");
    const { producerEconomyAccountsCollection } =
      await import("../../src/lib/db/repositories/producerEconomyAccounts");
    const { seedTER } = await import("../../src/lib/admin/seed/seedTER");
    const { seedTerenaProduction } = await import("../../src/lib/countries/ter/seedProduction");
    const { prepareTerenaOpeningMarket } = await import("./rules/terenaProducerFixture");
    const { runCorporationProducerMarket, createProducerWallets, producerWalletId } =
      await import("../../src/lib/turn/corporation/producerMarketPhase");
    const { treasuryPublicFundingMoves } =
      await import("../../src/lib/market/producerMarket/liveFundingRules");
    const { applyMoneyMove } = await import("../../src/lib/banking/moneyMove");
    const { withSessionDb } = await import("../../src/lib/db/sessionDb");
    const { default: opening } =
      await import("../../src/lib/countries/ter/data/terena_producer_opening_2028.json");
    const worldEpoch = database;
    await gameStateCollection(db).insertOne({
      _id: "current",
      preset: "2028-default",
      worldEpochId: worldEpoch,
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
    const options = {
      corporations: true,
      sovereignDebt: true,
      production: true,
      treasury: true,
      monetaryStocks: true,
    };
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        await seedTER(tx, false, () => {}, "2028-default", options);
        throw new Error("deliberate financial and production rollback");
      }),
      /deliberate financial and production rollback/
    );
    assert.equal(await corporationsCollection(db).countDocuments(), 0);
    assert.equal(await federalBudgetCollection(db).countDocuments(), 0);
    const { bondsCollection } = await import("../../src/lib/db/repositories/bonds");
    const { centralBanksCollection } = await import("../../src/lib/db/repositories/centralBanks");
    assert.equal(await bondsCollection(db).countDocuments(), 0);
    const { producerWideEconomyBaselineCollection } =
      await import("../../src/lib/db/repositories/producerWideEconomyBaseline");
    assert.equal(
      await producerWideEconomyBaselineCollection(db).countDocuments(),
      0,
      "Wholesale opening must roll back with financial records"
    );
    assert.equal(await centralBanksCollection(db).countDocuments(), 0);
    assert.equal(
      (await gameStateCollection(db).findOne({ _id: "current" }))?.producerOpening,
      undefined
    );
    await seedTER(db, false, console.log, "2028-default", options);
    assert.equal((await seedTerenaProduction(db)).status, "alreadyApplied");
    const scopes: ProducerWalletScope[] = [
      { kind: "households" as const, countryId: "TER", currency: "TRN" },
      { kind: "operatingPayee" as const, countryId: "TER", currency: "TRN" },
      { kind: "wideEconomy" as const, countryId: "TER", currency: "TRN" },
      { kind: "publicBuyer" as const, countryId: "TER", currency: "TRN" },
    ];
    await createProducerWallets(db, worldEpoch, scopes);
    const [households, operating, domesticSupplier, publicBuyer] = scopes.map((scope) =>
      producerWalletId(worldEpoch, scope)
    );
    const cashTotal = async () => {
      const companies = await corporationsCollection(db).find({}).toArray();
      const wallets = await producerEconomyAccountsCollection(db).find({}).toArray();
      return (
        companies.reduce(
          (sum, c) => sum + c.liquidCapital + (c.bankCharter?.cashReserves ?? 0),
          0
        ) +
        wallets.reduce((sum, row) => sum + row.cash, 0) +
        (await federalBudgetCollection(db).findOne({ _id: "TER" }))!.treasuryCashLocal!
      );
    };
    const before = await cashTotal();
    const { moneySupplySnapshotsCollection } =
      await import("../../src/lib/db/repositories/moneySupplySnapshots");
    const { seedTerenaMonetaryStocks } =
      await import("../../src/lib/countries/ter/seedMonetaryStocks");
    const observation = await moneySupplySnapshotsCollection(db).findOne({ _id: "0:TRN" });
    assert.equal(observation?.externalBroadMoney, 3_606_000_000_000);
    assert.equal(observation.bankVaultCash, 10_000_000);
    const { politicalPartiesCollection } =
      await import("../../src/lib/db/repositories/politicalParties");
    const partyCash = (
      await politicalPartiesCollection(db).find({ countryId: "TER" }).toArray()
    ).reduce((sum, party) => sum + party.treasury, 0);
    assert.equal(partyCash, 3_850_000);
    assert.equal(observation.partyLiquid, partyCash);
    assert.equal(observation.m2, 3_658_270_000_000 + partyCash);
    assert.deepEqual(await seedTerenaMonetaryStocks(db), { inserted: false, preserved: true });
    const evidence = [];
    for (const turn of [1, 2]) {
      // Explicit isolated subsystem fence, not a claim that the draft passed world preflight.
      await gameStateCollection(db).updateOne(
        { _id: "current" },
        {
          $set: {
            isActive: true,
            isProcessing: true,
            processingKind: "turn",
            processingTargetTurn: turn,
          },
        }
      );
      const moves = treasuryPublicFundingMoves(worldEpoch, turn, [
        {
          walletId: publicBuyer,
          countryId: "TER",
          budgetId: "TER",
          currencyCode: "TRN",
          localPerAnchor: 2,
          amountLocal: opening.verificationProcurement.treasuryFundingTrn,
        },
      ]);
      for (const move of moves) {
        await applyMoneyMove(db, move);
        await applyMoneyMove(db, move);
      }
      const corporations = await corporationsCollection(db).find({ countryId: "TER" }).toArray();
      const sectors = await corporateSectorsCollection(db).find({ countryId: "TER" }).toArray();
      const plan = prepareTerenaOpeningMarket({
        worldEpoch,
        turn,
        sectors,
        corporations,
        domesticSupplier,
        publicBuyer,
      });
      const run = () =>
        runCorporationProducerMarket(db, {
          worldEpoch,
          turn,
          corporations,
          walletScopes: [...scopes, ...plan.walletScopes],
          rates: new Map([["TRN", 2]]),
          prepare: () => plan.prepared,
          demand: { externalOffers: plan.externalOffers, externalOrders: plan.externalOrders },
        });
      const settled = await run();
      const after = await cashTotal();
      assert.ok(
        Math.abs(after - before) < 0.01,
        "Cash conserved across public funding and settlement"
      );
      await run();
      assert.ok(Math.abs((await cashTotal()) - after) < 0.01, "Replay creates no money");
      const receipts = settled.result.producers;
      assert.equal(receipts.length, 9);
      assert.ok(receipts.filter((r) => r.producedUnits > 0 && r.soldUnits > 0).length >= 2);
      assert.ok(receipts.some((r) => r.inputsConsumed > 0 && r.purchases > 0));
      const persisted = await corporateSectorsCollection(db).find({ countryId: "TER" }).toArray();
      for (const site of persisted) {
        assert.equal(site.producerSettlement?.turn, turn);
        assert.equal(site.producerInventory?.turn, turn);
      }
      evidence.push({
        turn,
        sites: receipts.map((r) => ({
          name: corporations.find((c) =>
            c._id.equals(sectors.find((s) => s._id.toHexString() === r.id)!.corporationId)
          )!.name,
          producedUnits: r.producedUnits,
          soldUnits: r.soldUnits,
          purchasesAnchor: r.purchases,
          inputsConsumedAnchor: r.inputsConsumed,
          wagesAnchor: r.labourPaid,
          revenueAnchor: r.revenue,
          profitAnchor: r.profit,
        })),
      });
    }
    await gameConfigCollection(db).updateOne(
      { _id: "default" },
      {
        $set: {
          privateBankingEnabled: true,
          bankPropTradingEnabled: false,
          bankContagionEnabled: false,
        },
      }
    );
    const { processBankingTurn } = await import("../../src/lib/turn/bankingTurn");
    const { bankLoansCollection } = await import("../../src/lib/db/repositories/bankLoans");
    const { terenaOpeningId } = await import("../../src/lib/countries/ter/openingIds");
    const shorrenId = terenaOpeningId("corporation", "TER-CORP-08");
    await processBankingTurn(db, 3);
    const bank = (await corporationsCollection(db).findOne({ _id: shorrenId }))!;
    const loans = await bankLoansCollection(db).find({ bankCorporationId: shorrenId }).toArray();
    assert.equal(bank.bankCharter?.status, "active");
    assert.ok((bank.bankCharter.npcDeposits ?? 0) > 0, "Native household deposits were captured");
    assert.ok(loans.length > 0, "Native credit-band household claims were persisted");
    assert.ok(loans.every((loan) => loan.borrowerType === "npcBulk"));
    const authoritativeLoans = loans.reduce((sum, loan) => sum + loan.outstanding, 0);
    assert.ok(
      Math.abs(authoritativeLoans - (bank.bankCharter.totalLoans ?? 0)) < 0.000001,
      "Charter loan total reconciles with its actual credit-band claims"
    );
    const { bankBookEquity } = await import("../../src/lib/banking/valuation");
    const bookEquity = bankBookEquity(bank.bankCharter);
    assert.ok(
      Math.abs(
        (bank.bankCharter.cashReserves ?? 0) +
          authoritativeLoans -
          (bank.bankCharter.npcDeposits ?? 0) -
          bookEquity
      ) < 0.000001
    );
    const bankingCash = JSON.stringify({
      charter: bank.bankCharter,
      pool: (await centralBanksCollection(db).findOne({ _id: "TER" }))!.externalBroadMoney,
    });
    await processBankingTurn(db, 3);
    const replayedBank = (await corporationsCollection(db).findOne({ _id: shorrenId }))!;
    assert.equal(
      JSON.stringify({
        charter: replayedBank.bankCharter,
        pool: (await centralBanksCollection(db).findOne({ _id: "TER" }))!.externalBroadMoney,
      }),
      bankingCash
    );
    await gameConfigCollection(db).updateOne(
      { _id: "default" },
      { $set: { privateBankingEnabled: false } }
    );
    await gameStateCollection(db).updateOne(
      { _id: "current" },
      {
        $set: { isActive: false, isProcessing: false },
        $unset: { processingKind: "", processingTargetTurn: "" },
      }
    );
    assert.equal((await seedTerenaProduction(db)).status, "alreadyApplied");
    console.log(
      JSON.stringify({
        database,
        fullWorld: false,
        subsystemOnly: true,
        openingInputStockCreated: 0,
        cashCreatedByMarket: 0,
        cashConserved: true,
        treasuryProcurementTrn: 2 * opening.verificationProcurement.treasuryFundingTrn,
        treasuryRemainingTrn: (await federalBudgetCollection(db).findOne({ _id: "TER" }))!
          .treasuryCashLocal,
        nativeOpeningM2Trn: observation.m2,
        bankVaultExcludedFromM2Trn: observation.bankVaultCash,
        nativeExternalBroadMoneyTrn: (await centralBanksCollection(db).findOne({ _id: "TER" }))!
          .externalBroadMoney,
        openingPartyCashTrn: partyCash,
        representativeBank: {
          name: bank.name,
          npcDepositsTrn: bank.bankCharter.npcDeposits,
          cashReservesTrn: bank.bankCharter.cashReserves,
          totalLoansTrn: bank.bankCharter.totalLoans,
          loanRecords: loans.length,
          borrowerTypes: [...new Set(loans.map((loan) => loan.borrowerType))],
          fullBackgroundCommercialBook: false,
          bookEquityTrn: bookEquity,
        },
        rollback: "passed",
        replay: "passed",
        evidence,
      })
    );
  } finally {
    await client.close();
    const pending = global._mongoClientPromise;
    global._mongoClientPromise = undefined;
    await (await pending?.catch(() => null))?.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
