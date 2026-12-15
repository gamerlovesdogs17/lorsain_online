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
    !/^lorsain-2-test-terena-finance-[a-z0-9-]+$/.test(database)
  )
    throw new Error("Supply a fresh --database=lorsain-2-test-terena-finance-<id>");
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
    const { bondsCollection } = await import("../../src/lib/db/repositories/bonds");
    const { bondMarketPoolsCollection } =
      await import("../../src/lib/db/repositories/bondMarketPools");
    const { federalBudgetCollection } = await import("../../src/lib/db/repositories/federalBudget");
    const { corporationsCollection } = await import("../../src/lib/db/repositories/corporations");
    const { seedTER } = await import("../../src/lib/admin/seed/seedTER");
    const { seedTerenaSovereign } = await import("../../src/lib/countries/ter/seedSovereign");
    const { loadSovereignCouponBooks } = await import("../../src/lib/bonds/sovereignCouponBook");
    const now = new Date("2028-01-01T00:00:00Z");
    await gameStateCollection(db).insertOne({
      _id: "current",
      preset: "2028-default",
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
    } as never);
    await seedTER(db, false, console.log, "2028-default", {
      corporations: true,
      sovereignDebt: true,
      treasury: true,
    });
    const rows = await bondsCollection(db).find({ countryId: "TER" }).toArray();
    assert.equal(rows.length, 64);
    assert.equal(
      rows.reduce((sum, row) => sum + row.totalIssued, 0),
      2_106_000_000_000
    );
    assert.equal(
      rows.reduce((sum, row) => sum + (row.centralBankHoldings ?? 0) * row.faceValue, 0),
      540_000_000_000
    );
    assert.equal(
      rows.reduce((sum, row) => sum + row.publicFloat * row.faceValue, 0),
      1_566_000_000_000
    );
    assert.deepEqual((await loadSovereignCouponBooks(db, ["TER"])).get("TER"), {
      face: 2_106_000_000_000,
      annualCoupon: 84_240_000_000,
    });
    const budget = await federalBudgetCollection(db).findOne({ _id: "TER" });
    assert.equal(budget?.debt.principal, 2_106_000_000_000);
    assert.equal(budget.spending.debtInterest, 84_240_000_000);
    assert.equal(budget.treasuryCashLocal, 50_000_000_000);
    assert.equal(await corporationsCollection(db).countDocuments({ countryId: "TER" }), 9);
    assert.equal((await bondMarketPoolsCollection(db).findOne({ _id: "TRN" }))?.cashLocal, 0);
    const { seedTerenaTreasury } = await import("../../src/lib/countries/ter/seedTreasury");
    const { spendFromTreasury } = await import("../../src/lib/budget/treasurySpend");
    const spend = () =>
      spendFromTreasury(db, "TER", 1_000_000_000, {
        witness: {
          key: "terena-opening-cash-fixture",
          flow: "settlement_play",
          site: "rebase/verify-terena-sovereign",
          treasuryCashLedgerEnabled: true,
          ledger: {
            context: {
              turn: 1,
              preset: "2028-default",
              treasuryCashLedgerEnabled: true,
              ledgerShadowEnabled: true,
              rates: new Map([["TRN", 2]]),
              treasuryCurrencies: new Map([["TER", "TRN"]]),
            },
          },
        },
      });
    await spend();
    await spend();
    assert.equal(
      (await federalBudgetCollection(db).findOne({ _id: "TER" }))?.treasuryCashLocal,
      49_000_000_000
    );
    assert.deepEqual(await seedTerenaTreasury(db), { funded: false, preserved: true });
    assert.equal(
      (await federalBudgetCollection(db).findOne({ _id: "TER" }))?.treasuryCashLocal,
      49_000_000_000
    );
    assert.equal(
      (await federalBudgetCollection(db).findOne({ _id: "TER" }))?.debt.principal,
      2_106_000_000_000
    );
    const { settleFundedSovereignCoupons } =
      await import("../../src/lib/banking/fundedSovereignCoupons");
    const payCoupons = async () =>
      settleFundedSovereignCoupons(
        db,
        (await federalBudgetCollection(db).findOne({ _id: "TER" }))!,
        { turn: 1, bonds: rows, anchorRate: 2, forexEnabled: false, corporateQuotes: new Map() }
      );
    await payCoupons();
    const afterCoupons = (await federalBudgetCollection(db).findOne({ _id: "TER" }))!
      .treasuryCashLocal!;
    const couponCash = (await bondMarketPoolsCollection(db).findOne({ _id: "TRN" }))!.cashLocal;
    assert.ok(Math.abs(couponCash - 1_305_000_000) < 0.01);
    assert.ok(Math.abs(afterCoupons - (49_000_000_000 - couponCash)) < 0.01);
    await payCoupons();
    assert.equal(
      (await federalBudgetCollection(db).findOne({ _id: "TER" }))!.treasuryCashLocal,
      afterCoupons
    );
    assert.equal(
      (await bondMarketPoolsCollection(db).findOne({ _id: "TRN" }))!.cashLocal,
      couponCash
    );
    await bondsCollection(db).updateOne({ _id: rows[0]._id }, { $set: { marketPrice: 0.75 } });
    await bondMarketPoolsCollection(db).updateOne({ _id: "TRN" }, { $set: { cashLocal: 123 } });
    assert.deepEqual(await seedTerenaSovereign(db, now), { inserted: 0, preserved: 64 });
    assert.equal((await bondsCollection(db).findOne({ _id: rows[0]._id }))?.marketPrice, 0.75);
    assert.equal((await bondMarketPoolsCollection(db).findOne({ _id: "TRN" }))?.cashLocal, 123);
    await gameStateCollection(db).updateOne({ _id: "current" }, { $set: { isActive: true } });
    await assert.rejects(seedTerenaSovereign(db, now), /empty opening/);
    await gameStateCollection(db).updateOne({ _id: "current" }, { $set: { isActive: false } });
    console.log(
      JSON.stringify({
        database,
        instruments: 64,
        principalTrn: 2_106_000_000_000,
        annualCouponsTrn: 84_240_000_000,
        centralBankFaceTrn: 540_000_000_000,
        institutionalFaceTrn: 1_566_000_000_000,
        newBorrowing: 0,
        treasuryFunded: true,
        openingTreasuryTrn: 50_000_000_000,
        fundedExpenseTrn: 1_000_000_000,
        sovereignExternalCouponCashTrn: couponCash,
        centralBankCoupons: "native consolidated holdings; no external cash claim",
        remainingTreasuryAfterCouponsTrn: afterCoupons,
        replay: "passed",
        fixtureMutatedForReplay: true,
        fullWorld: false,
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
