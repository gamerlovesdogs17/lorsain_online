import assert from "node:assert/strict";
import { MongoClient } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

async function main() {
  const [arg, ...extra] = process.argv.slice(2);
  const database = arg?.replace(/^--database=/, "");
  if (
    !arg?.startsWith("--database=") ||
    extra.length ||
    !database ||
    !/^lorsain-2-test-terena-recurring-[a-z0-9-]+$/.test(database)
  )
    throw new Error("Supply a fresh --database=lorsain-2-test-terena-recurring-<id>");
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
    const { corporationsCollection } = await import("../../src/lib/db/repositories/corporations");
    const { corporateSectorsCollection } =
      await import("../../src/lib/db/repositories/corporateSectors");
    const { producerEconomyAccountsCollection } =
      await import("../../src/lib/db/repositories/producerEconomyAccounts");
    const { centralBanksCollection } = await import("../../src/lib/db/repositories/centralBanks");
    const { producerWideEconomyBaselineCollection } =
      await import("../../src/lib/db/repositories/producerWideEconomyBaseline");
    const { seedTER } = await import("../../src/lib/admin/seed/seedTER");
    const { seedTerenaProduction } = await import("../../src/lib/countries/ter/seedProduction");
    const { prepareTerenaOpeningProducer } =
      await import("../../src/lib/countries/ter/openingProducer");
    const { wideEconomyOffers, wideEconomyFallbackOffers } =
      await import("../../src/lib/market/producerMarket/wideEconomyRules");
    const { shadowBook } = await import("../../src/lib/market/producerMarket/shadowCarryRules");
    const { isStateScopedCommodity, commodityBookScope } =
      await import("../../src/lib/market/rules/commodityMarketScope");
    const { COMMODITY_BASE_PRICES } = await import("../../src/lib/constants/commodities");
    const { HOUSEHOLD_CONSUMER_BASKET } =
      await import("../../src/lib/market/producerMarket/householdRules");
    const { STORE_MARKUP_DEFAULT } = await import("../../src/lib/stores/rules/storeRules");
    const { conservedHouseholdSpendingPowerMoves } =
      await import("../../src/lib/market/producerMarket/liveFundingRules");
    const { applyMoneyMove } = await import("../../src/lib/banking/moneyMove");
    const { runCorporationProducerMarket, createProducerWallets, producerWalletId } =
      await import("../../src/lib/turn/corporation/producerMarketPhase");
    const { planFundedClose } = await import("../../src/lib/turn/corporation/fundedProducerTurn");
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
    await seedTER(db, false, console.log, "2028-default", {
      corporations: true,
      sovereignDebt: true,
      production: true,
      treasury: true,
      monetaryStocks: true,
    });
    const baseline = (await producerWideEconomyBaselineCollection<{
      _id: string;
      units: Record<string, number>;
      realGdp: Record<string, number>;
      countryOfState: Record<string, string>;
      weight?: Record<string, number>;
      classification: string;
    }>(db).findOne({ _id: worldEpoch }))!;
    assert.equal(baseline.classification, "provisional calibration assumption");
    const baselineBefore = JSON.stringify(baseline);
    const companies = await corporationsCollection(db).find({ countryId: "TER" }).toArray();
    const initialSites = await corporateSectorsCollection(db).find({ countryId: "TER" }).toArray();
    const byCompany = new Map(companies.map((c) => [c._id.toHexString(), c]));
    const initial = initialSites.map((sector) =>
      prepareTerenaOpeningProducer({
        corporation: byCompany.get(sector.corporationId.toHexString())!,
        sector,
        worldEpoch,
        turn: 1,
      })
    );
    const wideScope = { kind: "wideEconomy" as const, countryId: "TER", currency: "TRN" as const };
    const scopes = [...initial.flatMap((p) => p.walletScopes), wideScope];
    await createProducerWallets(db, worldEpoch, scopes);
    const supplierId = producerWalletId(worldEpoch, wideScope);
    const householdScopes = [
      ...new Map(
        scopes
          .filter((s) => s.kind === "households")
          .map((s) => [producerWalletId(worldEpoch, s), s])
      ).values(),
    ];
    const bank = (await centralBanksCollection(db).findOne({ _id: "TER" }))!;
    // One conserved opening withdrawal of three periods' representative native wages.
    // Subsequent household purchases draw only remaining cash and earned native income.
    const openingMoves = conservedHouseholdSpendingPowerMoves(worldEpoch, 0, [
      {
        countryId: "TER",
        centralBankId: "TER",
        currencyCode: "TRN",
        localPerAnchor: 2,
        centralBankCashLocal: bank.externalBroadMoney!,
        credits: householdScopes.map((scope) => ({
          walletId: producerWalletId(worldEpoch, scope),
          amountLocal:
            3 *
            2 *
            initial
              .filter((p) => p.prepared.plan.stateId === scope.stateId)
              .reduce((sum, p) => sum + p.prepared.plan.labourCost, 0),
        })),
      },
    ]);
    const totalCash = async () => {
      const corps = await corporationsCollection(db).find({}).toArray();
      const wallets = await producerEconomyAccountsCollection(db).find({}).toArray();
      const cb = (await centralBanksCollection(db).findOne({ _id: "TER" }))!;
      return (
        cb.externalBroadMoney! +
        corps.reduce((sum, c) => sum + c.liquidCapital + (c.bankCharter?.cashReserves ?? 0), 0) +
        wallets.reduce((sum, w) => sum + w.cash, 0)
      );
    };
    const openingCash = await totalCash();
    for (const move of openingMoves) {
      await applyMoneyMove(db, move);
      await applyMoneyMove(db, move);
    }
    assert.ok(Math.abs((await totalCash()) - openingCash) < 0.01);
    const evidence = [];
    for (let turn = 1; turn <= 12; turn++) {
      // Isolated subsystem fence only: this does not certify full-world preflight.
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
      const corporations = await corporationsCollection(db).find({ countryId: "TER" }).toArray();
      const sectors = await corporateSectorsCollection(db).find({ countryId: "TER" }).toArray();
      const native = sectors.map((sector) =>
        prepareTerenaOpeningProducer({
          corporation: corporations.find((c) => c._id.equals(sector.corporationId))!,
          sector,
          worldEpoch,
          turn,
        })
      );
      const offers = wideEconomyOffers({
        baseline: baseline as never,
        realGdpNow: new Map(Object.entries(baseline.realGdp)),
        referencePrice: (commodity) =>
          COMMODITY_BASE_PRICES[commodity as keyof typeof COMMODITY_BASE_PRICES] ?? null,
        isStateScoped: (commodity) => isStateScopedCommodity(commodity as never),
        mapBook: (book, commodity, country) => shadowBook(book, commodity, country),
        accountId: () => supplierId,
      });
      const wallets = householdScopes.map((scope) => ({
        accountId: producerWalletId(worldEpoch, scope),
        countryId: "TER",
        stateId: scope.stateId,
        spendFraction: 0.8,
        stores: {
          markup: STORE_MARKUP_DEFAULT,
          coverage: sectors.some((s) => s.stateId === scope.stateId && s.sectorType === "retail")
            ? 1
            : 0,
        },
        products: Object.entries(HOUSEHOLD_CONSUMER_BASKET).map(([commodity, weight]) => ({
          commodity,
          weight: weight!,
          book:
            commodityBookScope(commodity as never) === "world"
              ? "world"
              : shadowBook(`state:${scope.stateId}`, commodity, "TER"),
          maximumUnitPrice:
            COMMODITY_BASE_PRICES[commodity as keyof typeof COMMODITY_BASE_PRICES] * 1.25,
        })),
      }));
      const run = () =>
        runCorporationProducerMarket(db, {
          worldEpoch,
          turn,
          corporations,
          walletScopes: scopes,
          rates: new Map([["TRN", 2]]),
          prepare: () => native.map((p) => p.prepared),
          demand: {
            residualOffers: wideEconomyFallbackOffers(offers),
            households: wallets,
            storeMarkup: STORE_MARKUP_DEFAULT,
          },
          close: (market) => {
            const profits = new Map<string, number>();
            for (const p of market.producers) {
              const id = sectors
                .find((s) => s._id.toHexString() === p.id)!
                .corporationId.toHexString();
              profits.set(id, (profits.get(id) ?? 0) + p.profit);
            }
            const party = (id: string) => ({
              id,
              collection: "producerEconomyAccounts",
              filter: { _id: id },
              path: "cash",
              currencyCode: "TRN",
              localPerAnchor: 2,
            });
            return {
              transfers: planFundedClose({
                settledProfitByCorp: profits,
                closingCash: new Map(market.accounts.map((a) => [a.id, a.cash])),
                ownerKindByCompany: new Map(
                  corporations.map((c) => [c._id.toHexString(), "ai" as const])
                ),
                householdFor: (id) =>
                  native.find((n) => n.prepared.plan.accountId === id)?.prepared.plan
                    .labourRecipientAccountId ?? null,
                householdForPayee: new Map(
                  native.map((n) => [
                    n.prepared.plan.operatingRecipientAccountId,
                    n.prepared.plan.labourRecipientAccountId,
                  ])
                ),
                corpParty: party,
                walletParty: party,
              }).map((t) => ({
                reason: t.reason,
                fromAccountId: t.from.id,
                toAccountId: t.to.id,
                amountAnchor: t.amountAnchor,
              })),
            };
          },
        });
      const settled = await run();
      const cash = await totalCash();
      assert.ok(
        Math.abs(cash - openingCash) < 0.02,
        "Native settlement conserves cash including the monetary pool"
      );
      const replayInventory = JSON.stringify(
        await corporateSectorsCollection(db).find({ countryId: "TER" }).sort({ _id: 1 }).toArray()
      );
      await run();
      assert.equal(
        JSON.stringify(
          await corporateSectorsCollection(db).find({ countryId: "TER" }).sort({ _id: 1 }).toArray()
        ),
        replayInventory
      );
      assert.ok(
        Math.abs((await totalCash()) - cash) < 0.02,
        "Replay cannot duplicate income or inventories"
      );
      assert.equal(settled.result.producers.length, 9);
      const persisted = await corporateSectorsCollection(db).find({ countryId: "TER" }).toArray();
      const remaining = await corporationsCollection(db).find({ countryId: "TER" }).toArray();
      evidence.push({
        turn,
        sites: settled.result.producers.map((p) => {
          const site = persisted.find((s) => s._id.toHexString() === p.id)!;
          const company = remaining.find((c) => c._id.equals(site.corporationId))!;
          return {
            name: company.name,
            workers: site.workers,
            preparedCrew: native.find((n) => n.prepared.plan.id === p.id)!.headcount.workers,
            desiredCrew: native.find((n) => n.prepared.plan.id === p.id)!.headcount.desiredWorkers,
            facilities: site.plantCount,
            utilization: p.capacityUnits > 0 ? p.activeUnits / p.capacityUnits : 0,
            output: p.producedUnits,
            sold: p.soldUnits,
            payrollTrn: p.labourPaid * 2,
            inputCostTrn: p.inputsConsumed * 2,
            purchasesTrn: p.purchases * 2,
            otherOperatingTrn: p.otherOperatingPaid * 2,
            revenueTrn: p.revenue * 2,
            profitTrn: p.profit * 2,
            cashTrn: company.liquidCapital,
            inventory: site.producerInventory,
          };
        }),
        storeSales: settled.result.storeSales,
      });
    }
    await gameStateCollection(db).updateOne(
      { _id: "current" },
      {
        $set: { isActive: false, isProcessing: false },
        $unset: { processingKind: "", processingTargetTurn: "" },
      }
    );
    assert.equal((await seedTerenaProduction(db)).status, "alreadyApplied");
    assert.equal(
      JSON.stringify(
        await producerWideEconomyBaselineCollection<{
          _id: string;
          units: Record<string, number>;
          realGdp: Record<string, number>;
          countryOfState: Record<string, string>;
          weight?: Record<string, number>;
          classification: string;
        }>(db).findOne({ _id: worldEpoch })
      ),
      baselineBefore
    );
    assert.ok(
      evidence.some((e) => e.sites.some((s) => s.name === "Varelia Stores" && s.revenueTrn > 0)),
      "Native retail must make funded household sales"
    );
    console.log(
      JSON.stringify({
        database,
        subsystemOnly: true,
        fullWorld: false,
        periods: 12,
        openingHouseholdFunding: "conserved three-period native wage draw, once",
        cashCreated: 0,
        recurringSupply:
          "native wider-economy provisional baseline; not explicit extraction or a closed material balance",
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
