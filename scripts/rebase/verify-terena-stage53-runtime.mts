import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { MongoClient, type Db } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

/**
 * Stage 5.3 integrated native-turn verification on an isolated Internal Alpha
 * target with a player-founded company and enacted Terena fiscal cash law.
 * Preserved worlds are never reset, modified, or advanced.
 */
async function main() {
  const [arg, ...extra] = process.argv.slice(2);
  const database = arg?.replace(/^--database=/, "");
  const throughTurn = Number(
    extra.find((value) => value.startsWith("--through-turn="))?.split("=")[1] ?? "63"
  );
  const maxTurnsPerInvocation = Number(
    extra.find((value) => value.startsWith("--max-turns="))?.split("=")[1] ?? "128"
  );
  const reportPath =
    extra.find((value) => value.startsWith("--report="))?.replace(/^--report=/, "") ??
    `docs/rebase/evidence/terena-stage53-runtime-${database}.json`;
  const allowWarnings = extra.includes("--allow-warnings");
  if (
    !arg?.startsWith("--database=") ||
    !database ||
    !/^lorsain-2-dev-terena-processing-internal-alpha-[a-z0-9-]+$/.test(database) ||
    database === "lorsain-2-dev-terena-processing-internal-alpha-20261220-s21" ||
    extra.some(
      (value) =>
        value !== arg &&
        value !== reportPath &&
        value !== "--allow-warnings" &&
        !value.startsWith("--through-turn=") &&
        !value.startsWith("--max-turns=") &&
        !value.startsWith("--report=")
    ) ||
    !Number.isSafeInteger(throughTurn) ||
    throughTurn < 4 ||
    throughTurn > 240 ||
    !Number.isSafeInteger(maxTurnsPerInvocation) ||
    maxTurnsPerInvocation < 1
  )
    throw new Error(
      "Supply --database=lorsain-2-dev-terena-processing-internal-alpha-<id> [--through-turn=N] [--max-turns=N] [--report=path] [--allow-warnings]"
    );

  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    process.env[key] = randomBytes(32).toString("hex");

  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  const acceptedTurns: Array<Record<string, unknown>> = [];
  const report: Record<string, unknown> = {
    database,
    scope: "Stage 5.3 integrated economic demonstration on a fresh isolated Internal Alpha target",
    sourceRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    throughTurn,
    acceptedTurns,
  };
  let stop: (() => Promise<unknown>) | undefined;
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
    const { federalBudgetCollection } = await import("../../src/lib/db/repositories/federalBudget");
    const { backgroundEconomyBooksCollection, backgroundBusinessSectorsCollection } =
      await import("../../src/lib/db/repositories/backgroundEconomy");
    const { centralBanksCollection } = await import("../../src/lib/db/repositories/centralBanks");
    const { corporationsCollection } = await import("../../src/lib/db/repositories/corporations");
    const { corporateSectorsCollection } =
      await import("../../src/lib/db/repositories/corporateSectors");
    const { billsCollection } = await import("../../src/lib/db/repositories/bills");
    const { electedOfficialsCollection } =
      await import("../../src/lib/db/repositories/electedOfficials");
    const { tableBaselineBills } = await import("../../src/lib/appropriations/baselineBills");
    const { scheduleTerenaNpcBusiness } =
      await import("../../src/lib/countries/ter/legislature/scheduling");
    const { executePresidentialBillAction } = await import("../../src/lib/presidentialBillAction");

    const until = async () => {
      await drainDeferredTurnWork();
      const deadline = Date.now() + 60_000;
      while (globalThis._ahdPostTurnScansRunning && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 100));
      assert.notEqual(globalThis._ahdPostTurnScansRunning, true, "Post-turn scans did not finish");
    };

    const playerCorporation = await corporationsCollection(db).findOne({
      name: "Voss Valley Foods",
    });
    assert(playerCorporation, "The ordinary player corporation must exist before the run");
    const playerCorpId = playerCorporation._id;

    const ensureFiscalProcess = async (currentTurn: number) => {
      const filedPeriods = new Set(
        (
          await billsCollection(db)
            .find(
              { countryId: "TER", "supplyPlan.terenaCashPolicy": "TER-DEV-FISCAL-1" },
              { projection: { "supplyPlan.periodStart": 1 } }
            )
            .toArray()
        ).map((bill) => bill.supplyPlan?.periodStart)
      );
      for (const [periodStart, filingTurn] of [
        [1, 1],
        [49, 25],
      ] as const) {
        if (filedPeriods.has(periodStart)) continue;
        if (currentTurn < filingTurn) continue;
        const filed = await tableBaselineBills(
          db,
          [
            {
              countryId: "TER" as const,
              chamber: "terAssembly",
              officeType: "terAssembly",
              periodStart,
              terenaCashPolicy: "TER-DEV-FISCAL-1" as const,
            },
          ],
          filingTurn,
          "2028-default"
        );
        if (filed > 0) await scheduleTerenaNpcBusiness(db, new Date(), filingTurn);
      }
      const president = await electedOfficialsCollection(db).findOne({
        countryId: "TER",
        officeType: "president",
        nppId: { $ne: null },
        isNPP: true,
      });
      assert(president?.nppId, "A seated native President is required for assent");
      const enrolled = await billsCollection(db)
        .find(
          {
            countryId: "TER",
            status: "enrolled",
            "supplyPlan.terenaCashPolicy": "TER-DEV-FISCAL-1",
          },
          { projection: { supplyPlan: 1, votesFor: 1, votesAgainst: 1 } }
        )
        .toArray();
      for (const bill of enrolled) {
        if ((bill.votesFor ?? 0) <= (bill.votesAgainst ?? 0)) continue;
        const budget = await federalBudgetCollection(db).findOne(
          { _id: "TER" },
          { projection: { "legislativeSupply.terenaCashLaws": 1 } }
        );
        const already = (budget?.legislativeSupply?.terenaCashLaws ?? []).some(
          (law: { billId?: string }) => law.billId === String(bill._id)
        );
        if (already) continue;
        const assent = await executePresidentialBillAction(
          db,
          bill._id,
          president.nppId,
          "sign",
          undefined,
          "npp"
        );
        if (!assent.success) throw new Error(`Fiscal assent failed: ${assent.error ?? "unknown"}`);
      }
    };

    const readSnapshot = async (turn: number) => {
      const [budget, book, sectors, bank, playerCorp, playerSectors, corps, bills] =
        await Promise.all([
          federalBudgetCollection(db).findOne(
            { _id: "TER" },
            {
              projection: {
                treasuryCashLocal: 1,
                legislativeSupply: 1,
                "revenue.total": 1,
                "spending.total": 1,
                "spending.debtInterest": 1,
                sovereignPaymentDistress: 1,
                sovereignCrisisState: 1,
                debt: 1,
                creditRating: 1,
              },
            }
          ),
          backgroundEconomyBooksCollection(db).findOne({ _id: "TER" }),
          backgroundBusinessSectorsCollection(db).find({ countryId: "TER" }).toArray(),
          centralBanksCollection(db).findOne(
            { _id: "TER" },
            { projection: { externalBroadMoney: 1 } }
          ),
          corporationsCollection(db).findOne(
            { _id: playerCorpId },
            {
              projection: {
                liquidCapital: 1,
                totalShares: 1,
                sharePrice: 1,
                marketingBudget: 1,
                ceoId: 1,
                employees: 1,
                isPrivate: 1,
              },
            }
          ),
          corporateSectorsCollection(db).find({ corporationId: playerCorpId }).toArray(),
          corporationsCollection(db)
            .find({ countryId: "TER" }, { projection: { liquidCapital: 1 } })
            .toArray(),
          billsCollection(db)
            .find(
              { countryId: "TER", "supplyPlan.terenaCashPolicy": "TER-DEV-FISCAL-1" },
              {
                projection: {
                  status: 1,
                  title: 1,
                  votesFor: 1,
                  votesAgainst: 1,
                  "supplyPlan.periodStart": 1,
                  supplyOutcome: 1,
                },
              }
            )
            .toArray(),
        ]);
      assert(book, "Background economy book is missing");
      assert(bank, "Central bank book is missing");
      if (book.lastCycle && turn > 0) {
        const b = book.bank;
        const assets =
          b.reservesLocal +
          b.householdLoansLocal +
          b.businessLoansLocal -
          b.loanLossAllowanceLocal +
          b.sovereignHoldingsLocal;
        const claims =
          b.householdDepositsLocal +
          b.businessDepositsLocal +
          b.centralBankBorrowingLocal +
          b.equityLocal;
        assert(
          Math.abs(assets - claims) <= Math.max(0.05, Math.abs(assets) * 1e-12),
          `Background bank identity failed at turn ${turn}`
        );
        const sectorDeposits = sectors.reduce((sum, row) => sum + row.depositsLocal, 0);
        const sectorLoans = sectors.reduce((sum, row) => sum + row.loansLocal, 0);
        const hh = book.households;
        const hhDeposits = hh.byRegion.reduce((sum, row) => sum + row.depositsLocal, 0);
        const hhLoans = hh.byRegion.reduce((sum, row) => sum + row.loansLocal, 0);
        assert(Math.abs(sectorDeposits - b.businessDepositsLocal) <= 0.05, "Sector deposits drift");
        assert(Math.abs(sectorLoans - b.businessLoansLocal) <= 0.05, "Sector loans drift");
        assert(
          Math.abs(hhDeposits - hh.depositsLocal) <= 0.05,
          "Regional household deposits drift"
        );
        assert(Math.abs(hhLoans - hh.loansLocal) <= 0.05, "Regional household loans drift");
        const external =
          b.currencyInCirculationLocal +
          b.householdDepositsLocal +
          b.businessDepositsLocal -
          (b.unresolvedNativeDrainLocal ?? 0);
        assert(
          Math.abs(external - book.lastObservedExternalBroadMoneyLocal) <= 0.05,
          "Broad money drift"
        );
        assert.equal(book.lastCycle.turn, turn, "Background cycle turn must match native turn");
      }
      return {
        turn,
        budget: budget
          ? {
              treasuryCashLocal: budget.treasuryCashLocal ?? null,
              revenueTotal: budget.revenue?.total ?? null,
              spendingTotal: budget.spending?.total ?? null,
              debtPrincipal: budget.debt?.principal ?? null,
              creditRating: budget.creditRating ?? null,
              cashLaws: (budget.legislativeSupply?.terenaCashLaws ?? []).map(
                (law: {
                  billId: string;
                  periodStart: number;
                  effectiveTurn: number;
                  through: number;
                  kind: string;
                }) => ({
                  billId: law.billId,
                  periodStart: law.periodStart,
                  effectiveTurn: law.effectiveTurn,
                  through: law.through,
                  kind: law.kind,
                })
              ),
            }
          : null,
        book: {
          lastProcessedTurn: book.lastProcessedTurn,
          cycleSequence: book.cycleSequence,
          settlementTurn: book.sovereignSettlementTurn ?? null,
          bank: {
            reservesLocal: book.bank.reservesLocal,
            householdLoansLocal: book.bank.householdLoansLocal,
            businessLoansLocal: book.bank.businessLoansLocal,
            sovereignHoldingsLocal: book.bank.sovereignHoldingsLocal,
            loanLossAllowanceLocal: book.bank.loanLossAllowanceLocal,
            householdDepositsLocal: book.bank.householdDepositsLocal,
            businessDepositsLocal: book.bank.businessDepositsLocal,
            centralBankBorrowingLocal: book.bank.centralBankBorrowingLocal,
            equityLocal: book.bank.equityLocal,
            capitalStanding: book.bank.capitalStanding,
            capitalRatio: book.bank.liquidity.capitalRatio,
            reserveRatio: book.bank.liquidity.reserveRatio,
            income: book.bank.income,
          },
          households: {
            depositsLocal: book.households.depositsLocal,
            loansLocal: book.households.loansLocal,
            lastWageIncomeLocal: book.households.lastWageIncomeLocal,
            lastConsumptionLocal: book.households.lastConsumptionLocal,
            lastSavingsLocal: book.households.lastSavingsLocal,
            lastTaxesLocal: book.households.lastTaxesLocal,
            loanStatus: book.households.loanStatus,
            unpaidTaxesLocal: book.households.unpaidTaxesLocal,
          },
          lastCycle: book.lastCycle,
          sectors: sectors.map((row) => ({
            sectorType: row.sectorType,
            employees: row.employees,
            annualCapacityLocal: row.annualCapacityLocal,
            depositsLocal: row.depositsLocal,
            loansLocal: row.loansLocal,
            wageArrearsLocal: row.wageArrearsLocal,
            unpaidPayrollLocal: row.unpaidPayrollLocal,
            investmentLastTurnLocal: row.investmentLastTurnLocal,
            netCashFlowLastTurnLocal: row.netCashFlowLastTurnLocal,
            loanStatus: row.loanStatus,
            arrears: row.arrearsPrincipalLocal + row.arrearsInterestLocal,
          })),
        },
        player: {
          characterId: playerCorp?.ceoId ? String(playerCorp.ceoId) : null,
          corporation: playerCorp
            ? {
                liquidCapital: playerCorp.liquidCapital,
                totalShares: playerCorp.totalShares,
                sharePrice: playerCorp.sharePrice,
                marketingBudget: playerCorp.marketingBudget ?? 0,
              }
            : null,
          sectors: playerSectors.map((sector) => ({
            sectorId: String(sector._id),
            stateId: sector.stateId,
            sectorType: sector.sectorType,
            workers: sector.workers ?? null,
            capitalStock: sector.capitalStock ?? null,
            plantCount: sector.plantCount ?? null,
            realizedRevenue: sector.realizedRevenue ?? null,
            profitMargin: sector.profitMargin ?? null,
            currentGrowthCost: sector.currentGrowthCost ?? null,
            productionPolicy: sector.productionPolicy ?? null,
            pricingPosture: sector.pricingPosture ?? null,
            wageLevel: sector.wageLevel ?? null,
            inventory: sector.inventory ?? null,
            lastProcessedTurn: sector.lastProcessedTurn ?? null,
          })),
        },
        npcEconomy: {
          corporations: corps.length,
          totalCorporateLiquid: corps.reduce((sum, row) => sum + (row.liquidCapital ?? 0), 0),
        },
        fiscalBills: bills.map((bill) => ({
          status: bill.status,
          title: bill.title,
          votesFor: bill.votesFor ?? 0,
          votesAgainst: bill.votesAgainst ?? 0,
          periodStart: bill.supplyPlan?.periodStart ?? null,
          outcome: bill.supplyOutcome?.status ?? null,
        })),
      };
    };

    const state = await gameStateCollection(db).findOne({ _id: "current" });
    if (!state) throw new Error("No game state");
    await ensureFiscalProcess(state.currentTurn);
    report.startingTurn = state.currentTurn;
    report.before = await readSnapshot(state.currentTurn);
    report.openings = {
      custodyBondIds: (await backgroundEconomyBooksCollection(db).findOne({ _id: "TER" }))
        ?.sovereignCustodyBondIds?.length,
      playerCorporationId: String(playerCorpId),
    };
    assert.equal(state.isActive, false);
    const started = await startTurnSystem();
    assert.equal(started.success, true, started.message);
    stop = stopTurnSystem;
    const deadline = Math.min(throughTurn, state.currentTurn + maxTurnsPerInvocation);
    for (let expectedTurn = state.currentTurn; expectedTurn < deadline; expectedTurn++) {
      const refusal = await terenaInternalAlphaProcessingRefusal(db, state, {
        databaseName: database,
        expectedTurn: state.currentTurn,
      });
      if (refusal) {
        report.refusal = { turn: state.currentTurn, refusal };
        console.error(JSON.stringify(report.refusal));
        break;
      }
      const deferredBefore = deferredTurnWorkOutcome();
      const startedAt = Date.now();
      const result = await processTurn();
      const durationMs = Date.now() - startedAt;
      await until();
      const warnings = result.warnings ?? [];
      const row: Record<string, unknown> = {
        turn: result.turn,
        durationMs,
        success: result.success,
        message: result.message,
        warnings,
        health: result.health,
      };
      acceptedTurns.push(row);
      if (!result.success || result.turn !== expectedTurn + 1) {
        report.failedTurn = row;
        console.error(JSON.stringify(row));
        break;
      }
      assert.equal(pendingDeferredTurnWork(), 0);
      assert.equal(deferredTurnWorkOutcome().failed, deferredBefore.failed);
      if (warnings.length && !allowWarnings) {
        report.warningTurn = row;
        console.error(JSON.stringify(row));
        break;
      }
      await ensureFiscalProcess(result.turn);
      const after = await readSnapshot(result.turn);
      row.after = {
        treasuryCashLocal: after.budget?.treasuryCashLocal,
        revenueTotal: after.budget?.revenueTotal,
        spendingTotal: after.budget?.spendingTotal,
        cashLaws: after.budget?.cashLaws.length,
        capitalStanding: after.book.bank.capitalStanding,
        equityLocal: after.book.bank.equityLocal,
        payrollPaidLocal: after.book.lastCycle?.payrollPaidLocal ?? null,
        nativeTaxLocal: after.book.lastCycle?.nativeTaxLocal ?? null,
        nativePrimarySpentLocal: after.book.lastCycle?.nativePrimarySpentLocal ?? null,
        consumptionLocal: after.book.lastCycle?.consumptionLocal ?? null,
        investmentFundedLocal: after.book.lastCycle?.investmentFundedLocal ?? null,
        couponIncomeLocal: after.book.lastCycle?.sovereignCouponIncomeLocal ?? null,
        principalReceiptsLocal: after.book.lastCycle?.sovereignPrincipalReceiptsLocal ?? null,
        wageArrearsLocal: after.book.lastCycle?.wageArrearsLocal ?? null,
        playerLiquidCapital: after.player.corporation?.liquidCapital ?? null,
        playerWorkers: after.player.sectors[0]?.workers ?? null,
        playerRevenue: after.player.sectors[0]?.realizedRevenue ?? null,
      };
      report.latest = after;
      const refreshedState = await gameStateCollection(db).findOne({ _id: "current" });
      if (refreshedState) Object.assign(state, refreshedState);
      console.log(
        JSON.stringify({
          turn: result.turn,
          durationMs,
          warnings: warnings.length,
          laws: after.budget?.cashLaws.length,
          tax: after.book.lastCycle?.nativeTaxLocal ?? null,
          primary: after.book.lastCycle?.nativePrimarySpentLocal ?? null,
          coupon: after.book.lastCycle?.sovereignCouponIncomeLocal ?? null,
          arrears: after.book.lastCycle?.wageArrearsLocal ?? null,
          standing: after.book.bank.capitalStanding,
          playerCash: after.player.corporation?.liquidCapital ?? null,
        })
      );
      writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
    }
    report.finishedTurn = (await gameStateCollection(db).findOne({ _id: "current" }))?.currentTurn;
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
    console.log(JSON.stringify({ report: reportPath, finishedTurn: report.finishedTurn }));
  } finally {
    if (stop) await stop();
    await client.close();
  }
}

await main();
process.exit(0);
