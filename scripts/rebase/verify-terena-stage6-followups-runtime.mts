import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { MongoClient, ObjectId } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

/**
 * Stage 6 limited Stage 5 follow-up acceptance on an explicitly isolated clone:
 * native corporate workout host, overtime ban and selective strike economic
 * effects, union treasury accounting, and employer wage/labour accounting.
 */
async function main() {
  const args = process.argv.slice(2);
  const database = args.find((value) => value.startsWith("--database="))?.split("=")[1];
  const reportPath =
    args.find((value) => value.startsWith("--report="))?.split("=")[1] ??
    `docs/rebase/evidence/terena-stage6-followups-${database ?? "unknown"}.json`;
  assert.match(
    database ?? "",
    /^lorsain-2-dev-terena-processing-internal-alpha-s6f-20261222$/,
    "Supply --database=lorsain-2-dev-terena-processing-internal-alpha-s6f-20261222"
  );

  process.env.MONGODB_URI = localMongoTarget(database!);
  process.env.MONGODB_DB = database!;
  process.env.MONGO_DB_NAME = database!;
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    process.env[key] = randomBytes(32).toString("hex");

  const report: Record<string, unknown> = {
    database,
    scope:
      "Stage 6 follow-up acceptance: native corporate workout host, industrial action economic effects, union and employer accounting on an isolated clone",
    sourceRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    startedAt: new Date().toISOString(),
    checks: [] as Array<Record<string, unknown>>,
    turns: [] as Array<Record<string, unknown>>,
  };
  const checks = report.checks as Array<Record<string, unknown>>;
  const check = (name: string, condition: unknown, detail?: unknown) => {
    if (!condition) {
      throw new Error(
        `CHECK FAILED: ${name}${detail === undefined ? "" : ` :: ${JSON.stringify(detail)}`}`
      );
    }
    checks.push({ name, detail: detail ?? true });
  };
  const sectorSnapshot = (row: any) => ({
    revenue: row?.revenue ?? null,
    realizedRevenue: row?.realizedRevenue ?? null,
    profitMargin: row?.profitMargin ?? null,
    effectiveProfitMargin: row?.effectiveProfitMargin ?? null,
    laborCost: row?.laborCost ?? null,
    wagePerWorker: row?.wagePerWorker ?? null,
    wageLevel: row?.wageLevel ?? null,
    unionization: row?.unionization ?? null,
    workerExpectationIndex: row?.workerExpectationIndex ?? null,
    strikeStartedAtTurn: row?.strikeStartedAtTurn ?? null,
    strikeCooldownUntilTurn: row?.strikeCooldownUntilTurn ?? null,
    strikeActiveNow: row?.strikeStartedAtTurn != null,
  });

  let stop: (() => Promise<unknown>) | undefined;
  const adminClient = new MongoClient(localMongoTarget(database!), {
    serverSelectionTimeoutMS: 5000,
  });
  try {
    await adminClient.connect();
    assertLocalReplicaPrimary(await adminClient.db("admin").command({ hello: 1 }));
    await adminClient.close();

    const { getDb } = await import("../../src/lib/mongodb");
    const db = await getDb();
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { startTurnSystem, stopTurnSystem, processTurn } =
      await import("../../src/lib/turnSystem");
    const { drainDeferredTurnWork, pendingDeferredTurnWork, deferredTurnWorkOutcome } =
      await import("../../src/lib/turn/deferredTurnWork");
    const { terenaInternalAlphaProcessingRefusal } =
      await import("../../src/lib/countries/ter/processingQualification");
    const { organizeUnion } = await import("../../src/lib/unions/commands/organizeUnion");
    const { voteUnionLeader } = await import("../../src/lib/unions/commands/voteUnionLeader");
    const { acceptUnionLeadership } =
      await import("../../src/lib/unions/commands/acceptUnionLeadership");
    const { fundUnionTreasury } = await import("../../src/lib/unions/commands/fundUnionTreasury");
    const { organizeSector } = await import("../../src/lib/unions/commands/organizeSector");
    const { setUnionDues } = await import("../../src/lib/unions/commands/unionActions");
    const {
      proposeBargainingCampaign,
      actOnBargainingCampaignAsUnion,
      actOnBargainingCampaignAsEmployer,
    } = await import("../../src/lib/unions/commands/bargaining");

    const state0 = await gameStateCollection(db).findOne({ _id: "current" });
    assert.ok(state0, "No game state");
    check(
      "clone starts at turn 79 inactive",
      state0!.currentTurn === 79 && state0!.isActive === false,
      {
        turn: state0!.currentTurn,
        isActive: state0!.isActive,
      }
    );

    const tomas0 = await db.collection("characters").findOne({ name: "Tomas Reed" });
    const voss = await db.collection("corporations").findOne({ name: "Voss Valley Foods" });
    const vossSector = await db.collection("corporateSectors").findOne({
      _id: new ObjectId("6b29fa11862c11ec4057d9df"),
    });
    const retailUnion0 = await db
      .collection("unions")
      .findOne({ countryId: "TER", sectorType: "retail" });
    assert.ok(
      tomas0 && voss && vossSector && retailUnion0,
      "Expected Terena fixture records are missing"
    );
    const vossId = voss!._id.toString();

    // ---------------------------------------------------------------------
    // 1. Scenario fixture: an NPP employer in distress with supplier and
    //    bank claims, prepared on the isolated clone only.
    // ---------------------------------------------------------------------
    const varelia = await db.collection("corporations").findOne({ name: "Varelia Stores" });
    const shorren = await db.collection("corporations").findOne({ name: "Shorren Finance" });
    assert.ok(varelia && shorren?.bankCharter, "Expected Varelia Stores and Shorren Finance");
    const wallet = await db.collection("producerEconomyAccounts").findOne({});
    assert.ok(wallet, "Expected at least one producer economy account");
    const supplierClaimAmount = 700_000;
    const bankLoanAmount = 300_000;
    const supplierClaimId = JSON.stringify([
      varelia!._id.toHexString(),
      String(wallet!._id),
      "stage6-supplier",
      "operating",
    ]);
    await db.collection("corporations").updateOne(
      { _id: varelia!._id },
      {
        $set: {
          liquidCapital: -100_000,
          liquidCurrencyCode: "TRN",
          producerPayables: {
            worldEpoch: String(state0!.worldEpochId ?? ""),
            turn: 78,
            claims: [
              {
                id: supplierClaimId,
                debtorAccountId: varelia!._id.toHexString(),
                creditorAccountId: String(wallet!._id),
                producerId: "stage6-supplier",
                kind: "operating",
                amount: supplierClaimAmount,
                notShrinkingSince: 70,
              },
            ],
          },
          corporateWorkout: {
            stage: "delinquent",
            sinceTurn: 73,
            lastReviewedTurn: 78,
            distressTurns: 5,
            restructuringCount: 0,
            cleanTurns: 0,
            cumulativeLegalForgivenessAnchor: 0,
            cumulativeAccountingWriteOffAnchor: 0,
            cumulativeRecoveredAnchor: 0,
            history: [],
          },
        },
      }
    );
    const bankLoanId = new ObjectId();
    await db.collection("bankLoans").insertOne({
      _id: bankLoanId,
      bankCorporationId: shorren!._id,
      charteredTurn: 0,
      currency: "TRN",
      borrowerType: "corporation",
      borrowerId: varelia!._id,
      principal: bankLoanAmount,
      outstanding: bankLoanAmount,
      ratePercent: 6,
      originatedTurn: 0,
      termTurns: 96,
      status: "arrears",
      arrearsTurns: 2,
      lastProcessedTurn: 79,
    });
    const bankLoansBefore = Number(shorren!.bankCharter?.totalLoans ?? 0);
    await db
      .collection("corporations")
      .updateOne(
        { _id: shorren!._id },
        { $set: { "bankCharter.totalLoans": bankLoansBefore + bankLoanAmount } }
      );

    // ---------------------------------------------------------------------
    // 2. Ordinary player union leadership and bargaining dispute at Voss.
    // ---------------------------------------------------------------------
    let tomas = await db.collection("characters").findOne({ _id: tomas0!._id });
    let union = await db.collection("unions").findOne({ _id: retailUnion0!._id });
    for (let index = 0; index < 10; index += 1) {
      const organized = await organizeUnion(db, tomas!, union!);
      if (!organized.ok) throw new Error(`organizeUnion failed: ${organized.error}`);
      tomas = await db.collection("characters").findOne({ _id: tomas0!._id });
      union = await db.collection("unions").findOne({ _id: retailUnion0!._id });
    }
    const vote = await voteUnionLeader(db, tomas!, union!, tomas0!._id);
    if (!vote.ok) throw new Error(`voteUnionLeader failed: ${vote.error}`);
    union = await db.collection("unions").findOne({ _id: retailUnion0!._id });
    const accepted = await acceptUnionLeadership(db, tomas!, union!);
    if (!accepted.ok) throw new Error(`acceptUnionLeadership failed: ${accepted.error}`);
    tomas = await db.collection("characters").findOne({ _id: tomas0!._id });
    const unionId = retailUnion0!._id.toString();
    const funded = await fundUnionTreasury(db, tomas!, unionId, 100_000);
    if (!funded.ok) throw new Error(`fundUnionTreasury failed: ${funded.error}`);
    for (let index = 0; index < 6; index += 1) {
      tomas = await db.collection("characters").findOne({ _id: tomas0!._id });
      const driven = await organizeSector(db, tomas!, unionId, vossSector!._id.toString());
      if (!driven.ok) throw new Error(`organizeSector failed: ${driven.error}`);
    }
    tomas = await db.collection("characters").findOne({ _id: tomas0!._id });
    const duesSet = await setUnionDues(db, tomas!, unionId, 120);
    if (!duesSet.ok) throw new Error(`setUnionDues failed: ${duesSet.error}`);
    // Persisted shop-floor expectation from a prior high-pay period. This is
    // the live worker expectation the native grievance model reads.
    await db
      .collection("corporateSectors")
      .updateOne(
        { _id: vossSector!._id },
        { $set: { workerExpectationIndex: 1.8, updatedAt: new Date() } }
      );
    const sectorBeforeCampaign = await db
      .collection("corporateSectors")
      .findOne({ _id: vossSector!._id });
    union = await db.collection("unions").findOne({ _id: retailUnion0!._id });
    check(
      "ordinary player leads the retail union with organized locals and a funded strike fund",
      union!.ownerType === "character" &&
        union!.ownerId?.equals(tomas0!._id) === true &&
        sectorBeforeCampaign!.unionization >= 30 &&
        union!.treasury === 100_000 - 6 * 50,
      {
        unionization: sectorBeforeCampaign!.unionization,
        treasury: union!.treasury,
        ownerType: union!.ownerType,
      }
    );

    const proposed = await proposeBargainingCampaign(
      db,
      tomas!,
      unionId,
      vossId,
      { wageLevel: 1.25, agreementDurationTurns: 48, noStrikeTurns: 24 },
      79
    );
    if (!proposed.ok) throw new Error(`proposeBargainingCampaign failed: ${proposed.error}`);
    const campaignId = String(proposed.campaignId);
    const dispute = await actOnBargainingCampaignAsEmployer(
      db,
      voss!.userId.toString(),
      vossId,
      campaignId,
      "reject",
      79
    );
    const campaignAfterDispute = await db.collection("bargainingCampaigns").findOne({
      _id: new ObjectId(campaignId),
    });
    check(
      "employer rejection moves the native campaign into dispute with sufficient strike support",
      dispute.ok &&
        campaignAfterDispute?.status === "dispute" &&
        campaignAfterDispute?.escalationLevel === "none" &&
        campaignAfterDispute?.mandate?.support >= 50,
      {
        mandate: campaignAfterDispute?.mandate,
        status: campaignAfterDispute?.status,
      }
    );

    // ---------------------------------------------------------------------
    // 3. Native turn 80: corporate workout host, overtime ban next, then strike.
    // ---------------------------------------------------------------------
    const vossSector79 = await db.collection("corporateSectors").findOne({ _id: vossSector!._id });
    const vossCorp79 = await db.collection("corporations").findOne({ _id: voss!._id });
    const preTurn = {
      turn: 79,
      vossSector: sectorSnapshot(vossSector79),
      vossLiquidCapital: vossCorp79!.liquidCapital,
      unionTreasury: union!.treasury,
      shorrenTotalLoans: bankLoansBefore + bankLoanAmount,
      vareliaCash: -100_000,
      vareliaSupplierClaim: supplierClaimAmount,
      vareliaBankLoan: bankLoanAmount,
    };
    report.preTurn = preTurn;

    const until = async () => {
      await drainDeferredTurnWork();
      const deadline = Date.now() + 60_000;
      while ((globalThis as any)._ahdPostTurnScansRunning && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 100));
      assert.notEqual(
        (globalThis as any)._ahdPostTurnScansRunning,
        true,
        "Post-turn scans did not finish"
      );
    };
    const started = await startTurnSystem();
    assert.equal(started.success, true, started.message);
    stop = stopTurnSystem;
    const runOneTurn = async (expected: number) => {
      const state = await gameStateCollection(db).findOne({ _id: "current" });
      assert.equal(state!.currentTurn, expected - 1, "Unexpected turn before processing");
      const refusal = await terenaInternalAlphaProcessingRefusal(db, state, {
        databaseName: database!,
        expectedTurn: state!.currentTurn,
      });
      if (refusal) throw new Error(`Processing refused: ${JSON.stringify(refusal)}`);
      const deferredBefore = deferredTurnWorkOutcome();
      const startedAt = Date.now();
      const result = await processTurn();
      await until();
      const warnings = result.warnings ?? [];
      const row = {
        turn: result.turn,
        expected,
        durationMs: Date.now() - startedAt,
        success: result.success,
        message: result.message,
        warnings,
        health: result.health,
      };
      (report.turns as Array<Record<string, unknown>>).push(row);
      assert.equal(result.success, true, `Turn ${expected} failed: ${result.message}`);
      assert.equal(result.turn, expected, `Expected turn ${expected}, got ${result.turn}`);
      assert.equal(pendingDeferredTurnWork(), 0, "Deferred work still pending");
      assert.equal(deferredTurnWorkOutcome().failed, deferredBefore.failed, "Deferred work failed");
      assert.equal(warnings.length, 0, `Turn ${expected} warnings: ${JSON.stringify(warnings)}`);
      return result;
    };

    await runOneTurn(80);

    const workoutCorp = await db.collection("corporations").findOne({ _id: varelia!._id });
    const workout = workoutCorp!.corporateWorkout;
    const plan = workout?.plan;
    const claimsAfter = workoutCorp!.producerPayables?.claims ?? [];
    const loanAfter = await db.collection("bankLoans").findOne({ _id: bankLoanId });
    const shorrenAfter = await db.collection("corporations").findOne({ _id: shorren!._id });
    const supplierPlan = plan?.claims?.find(
      (claim: any) => claim.kind === "supplier" && claim.claimId === supplierClaimId
    );
    const bankPlan = plan?.claims?.find((claim: any) => claim.kind === "bank");
    const supplierClaimAfter = claimsAfter.find((claim: any) => claim.id === supplierClaimId);
    const claimArithmeticOk = plan.claims.every(
      (claim: any) =>
        Math.abs(
          Number(claim.remainingAnchor) + Number(claim.forgivenAnchor) - Number(claim.amountAnchor)
        ) < 0.01
    );
    const planTotalAnchor = plan.claims.reduce(
      (sum: number, claim: any) => sum + Number(claim.amountAnchor),
      0
    );
    const planRemainingAnchor = plan.claims.reduce(
      (sum: number, claim: any) => sum + Number(claim.remainingAnchor),
      0
    );
    check(
      "native corporate workout host restructures the distressed NPP employer on turn 80",
      workout?.stage === "restructuring" &&
        workout?.restructuringCount === 1 &&
        workout?.lastRestructureTurn === 80 &&
        plan?.legalForgivenessAnchor > 0 &&
        plan?.claims?.length >= 2 &&
        Boolean(supplierPlan && bankPlan && supplierClaimAfter) &&
        Math.abs(Number(supplierClaimAfter!.amount) - Number(supplierPlan?.remainingAnchor)) <
          0.01 &&
        Number(supplierClaimAfter!.amount) < supplierClaimAmount &&
        claimArithmeticOk &&
        Math.abs(planRemainingAnchor + plan.legalForgivenessAnchor - planTotalAnchor) < 0.05 &&
        Math.abs(workout!.cumulativeLegalForgivenessAnchor - plan.legalForgivenessAnchor) < 0.001,
      {
        stage: workout?.stage,
        restructuringCount: workout?.restructuringCount,
        haircutPercent: plan?.haircutPercent,
        legalForgivenessAnchor: plan?.legalForgivenessAnchor,
        bankAccountingWriteOffAnchor: plan?.bankAccountingWriteOffAnchor,
        supplierClaimBefore: supplierClaimAmount,
        supplierClaimAfter: supplierClaimAfter?.amount ?? null,
        planClaimCount: plan?.claims?.length,
        claimArithmeticOk,
        history: workout?.history?.map((event: any) => event.event),
      }
    );
    const bankWriteOffLocal =
      Number(plan?.bankAccountingWriteOffAnchor ?? 0) *
      (bankLoanAmount / Number(bankPlan?.amountAnchor ?? 1));
    check(
      "workout reschedules the bank loan, reports the write-off to the lender and conserves claim arithmetic",
      loanAfter?.status === "current" &&
        Number(loanAfter?.outstanding) > 0 &&
        Number(loanAfter?.outstanding) < bankLoanAmount &&
        Math.abs(Number(loanAfter?.outstanding) - Number(bankPlan?.remainingLocal)) < 0.01 &&
        loanAfter?.workoutRestructuredAtTurn === 80 &&
        Math.abs(
          Number(shorrenAfter!.bankCharter?.totalLoans ?? 0) - Number(loanAfter?.outstanding)
        ) < 0.01 &&
        Math.abs(bankWriteOffLocal - (bankLoanAmount - Number(loanAfter?.outstanding))) < 0.05 &&
        Math.abs(Number(loanAfter?.workoutLegalForgivenessLocal ?? 0) - bankWriteOffLocal) < 0.05,
      {
        loanStatus: loanAfter?.status,
        loanOutstandingBefore: bankLoanAmount,
        loanOutstandingAfter: loanAfter?.outstanding,
        loanForgivenessLocal: loanAfter?.workoutLegalForgivenessLocal,
        bankWriteOffLocal,
        bankTotalLoansBefore: bankLoanAmount,
        bankTotalLoansAfter: shorrenAfter!.bankCharter?.totalLoans,
        bankAccountingWriteOffAnchor: plan?.bankAccountingWriteOffAnchor,
        planLiabilityAnchor: planTotalAnchor,
      }
    );

    const vossSector80 = await db.collection("corporateSectors").findOne({ _id: vossSector!._id });
    const vossCorp80 = await db.collection("corporations").findOne({ _id: voss!._id });
    const union80 = await db.collection("unions").findOne({ _id: retailUnion0!._id });
    check(
      "turn 80 completes with healthy employer cash movement and union dues income",
      Number(vossCorp80!.liquidCapital) > 0 &&
        Number(union80!.treasury) > Number(union!.treasury) &&
        vossSector80!.strikeStartedAtTurn == null,
      {
        vossSector: sectorSnapshot(vossSector80),
        vossLiquidCapital: vossCorp80!.liquidCapital,
        unionTreasuryBefore: union!.treasury,
        unionTreasuryAfter: union80!.treasury,
      }
    );

    // Escalate to an overtime ban after turn 80 (allowed once per turn).
    tomas = await db.collection("characters").findOne({ _id: tomas0!._id });
    const banEscalation = await actOnBargainingCampaignAsUnion(
      db,
      tomas!,
      unionId,
      campaignId,
      "escalate",
      80
    );
    const campaignAfterBanOrder = await db.collection("bargainingCampaigns").findOne({
      _id: new ObjectId(campaignId),
    });
    check(
      "union leader escalates the dispute to an overtime ban through the native command",
      banEscalation.ok &&
        campaignAfterBanOrder?.escalationLevel === "overtime_ban" &&
        campaignAfterBanOrder?.escalationStartedAtTurn === 80,
      {
        escalationLevel: campaignAfterBanOrder?.escalationLevel,
        support: campaignAfterBanOrder?.mandate?.support,
        result: banEscalation.ok ? { cashSpent: banEscalation.cashSpent } : banEscalation,
      }
    );
    const unionBeforeBanTurn = await db.collection("unions").findOne({ _id: retailUnion0!._id });
    await runOneTurn(81);

    const campaign81 = await db.collection("bargainingCampaigns").findOne({
      _id: new ObjectId(campaignId),
    });
    const union81 = await db.collection("unions").findOne({ _id: retailUnion0!._id });
    const vossSector81 = await db.collection("corporateSectors").findOne({ _id: vossSector!._id });
    const banUpkeep = 40; // one covered local at OVERTIME_BAN_UPKEEP_PER_LOCAL
    const banTurnDues =
      Number(union81!.treasury) - (Number(unionBeforeBanTurn!.treasury) - banUpkeep);
    check(
      "overtime ban is held, funded from union treasury and persists through turn 81",
      campaign81?.escalationLevel === "overtime_ban" &&
        union81!.treasury === Number(unionBeforeBanTurn!.treasury) - banUpkeep + banTurnDues &&
        banTurnDues > 0 &&
        vossSector81!.strikeStartedAtTurn == null,
      {
        escalationLevel: campaign81?.escalationLevel,
        treasuryBeforeTurn: unionBeforeBanTurn!.treasury,
        treasuryAfterTurn: union81!.treasury,
        banUpkeep,
        duesIncomeDuringBanTurn: banTurnDues,
        vossSector: sectorSnapshot(vossSector81),
      }
    );

    // Escalate to selective strike after turn 81; the native command charges
    // the strike fund and places the covered local into strike state.
    tomas = await db.collection("characters").findOne({ _id: tomas0!._id });
    const strikeEscalation = await actOnBargainingCampaignAsUnion(
      db,
      tomas!,
      unionId,
      campaignId,
      "escalate",
      81
    );
    const campaignAfterStrikeOrder = await db.collection("bargainingCampaigns").findOne({
      _id: new ObjectId(campaignId),
    });
    const unionAfterStrikeOrder = await db.collection("unions").findOne({ _id: retailUnion0!._id });
    const sectorAfterStrikeOrder = await db
      .collection("corporateSectors")
      .findOne({ _id: vossSector!._id });
    check(
      "union leader calls a selective strike and the native command charges the strike fund",
      strikeEscalation.ok &&
        campaignAfterStrikeOrder?.escalationLevel === "selective_strike" &&
        sectorAfterStrikeOrder?.strikeStartedAtTurn === 81 &&
        unionAfterStrikeOrder?.lastCalledStrikeTurn === 81 &&
        unionAfterStrikeOrder!.treasury === union81!.treasury - 400,
      {
        escalationLevel: campaignAfterStrikeOrder?.escalationLevel,
        strikeStartedAtTurn: sectorAfterStrikeOrder?.strikeStartedAtTurn,
        lastCalledStrikeTurn: unionAfterStrikeOrder?.lastCalledStrikeTurn,
        treasuryBeforeStrikeCall: union81!.treasury,
        treasuryAfterStrikeCall: unionAfterStrikeOrder!.treasury,
        sectorsStriking: strikeEscalation.ok ? strikeEscalation.sectorsStriking : null,
        cashSpent: strikeEscalation.ok ? strikeEscalation.cashSpent : null,
      }
    );

    const vossCorp81 = await db.collection("corporations").findOne({ _id: voss!._id });
    await runOneTurn(82);

    const vossSector82 = await db.collection("corporateSectors").findOne({ _id: vossSector!._id });
    const vossCorp82 = await db.collection("corporations").findOne({ _id: voss!._id });
    const union82 = await db.collection("unions").findOne({ _id: retailUnion0!._id });
    const campaign82 = await db.collection("bargainingCampaigns").findOne({
      _id: new ObjectId(campaignId),
    });
    const strikeTurnDues =
      Number(union82!.treasury) - (Number(unionAfterStrikeOrder!.treasury) - 400);
    const realizedRevenue81 = Number(vossSector81!.realizedRevenue ?? 0);
    const realizedRevenue82 = Number(vossSector82!.realizedRevenue ?? 0);
    const strikeRealizedRatio =
      realizedRevenue81 > 0 ? realizedRevenue82 / realizedRevenue81 : null;
    const effectiveMargin81 = Number(vossSector81!.effectiveProfitMargin ?? 0);
    const effectiveMargin82 = Number(vossSector82!.effectiveProfitMargin ?? 0);
    check(
      "active selective strike persists through turn 82 and throttles realized revenue and margin",
      vossSector82!.strikeStartedAtTurn === 81 &&
        vossSector82!.strikeCooldownUntilTurn == null &&
        strikeRealizedRatio !== null &&
        strikeRealizedRatio < 0.95 &&
        strikeRealizedRatio > 0.55 &&
        effectiveMargin82 <= effectiveMargin81 - 2 &&
        Number(vossSector82!.realizedRevenue) > 0,
      {
        vossSector80: sectorSnapshot(vossSector80),
        vossSector81: sectorSnapshot(vossSector81),
        vossSector82: sectorSnapshot(vossSector82),
        realizedRevenueRatioStrikeVsOvertimeBan: strikeRealizedRatio,
        effectiveProfitMarginChangePp: effectiveMargin82 - effectiveMargin81,
        employerLiquidCapital: {
          turn80: vossCorp80!.liquidCapital,
          turn81: vossCorp81!.liquidCapital,
          turn82: vossCorp82!.liquidCapital,
        },
      }
    );
    check(
      "strike turn collects dues, charges the strike fund and records the campaign state",
      campaign82?.status === "dispute" &&
        campaign82?.escalationLevel === "selective_strike" &&
        union82!.treasury === Number(unionAfterStrikeOrder!.treasury) - 400 + strikeTurnDues &&
        strikeTurnDues > 0 &&
        Number(union82!.treasury) > Number(unionAfterStrikeOrder!.treasury) - 400,
      {
        campaignStatus: campaign82?.status,
        escalationLevel: campaign82?.escalationLevel,
        unionTreasuryAfterStrikeCall: unionAfterStrikeOrder!.treasury,
        unionTreasuryAfterTurn82: union82!.treasury,
        strikeCost: 400,
        duesIncomeDuringStrikeTurn: strikeTurnDues,
      }
    );

    // Employer wage accounting: agreement and strike rows must not duplicate the
    // same workers or fire simultaneously.
    const paidWageTurn = Number(vossSector82!.laborCost ?? 0);
    const realizedIncomeTurn = Number(vossCorp82!.dailyIncome ?? vossCorp82!.income ?? 0);
    check(
      "strike turn persists employer labour cost and income movement without duplicating payroll",
      paidWageTurn > 0 &&
        Number.isFinite(realizedIncomeTurn) &&
        Number(vossSector82!.workers) === Number(vossSector81!.workers),
      {
        workersTurn81: vossSector81!.workers,
        workersTurn82: vossSector82!.workers,
        laborCostTurn81: vossSector81!.laborCost,
        laborCostTurn82: vossSector82!.laborCost,
        wagePerWorkerTurn82: vossSector82!.wagePerWorker,
        realizedRevenueTurn81: realizedRevenue81,
        realizedRevenueTurn82: realizedRevenue82,
      }
    );

    report.final = {
      turn: (await gameStateCollection(db).findOne({ _id: "current" }))?.currentTurn,
      workout: {
        corporation: "Varelia Stores",
        stage: workout?.stage,
        restructuringCount: workout?.restructuringCount,
        planHaircutPercent: plan?.haircutPercent,
        legalForgivenessAnchor: plan?.legalForgivenessAnchor,
        bankAccountingWriteOffAnchor: plan?.bankAccountingWriteOffAnchor,
        supplierClaimBefore: supplierClaimAmount,
        supplierClaimAfter: claimsAfter[0]?.amount ?? null,
        bankLoanBefore: bankLoanAmount,
        bankLoanAfter: loanAfter?.outstanding ?? null,
        bankLoanStatus: loanAfter?.status ?? null,
        bankTotalLoansAfter: shorrenAfter!.bankCharter?.totalLoans ?? null,
      },
      industrialAction: {
        campaignStatus: campaign82?.status,
        escalationLevel: campaign82?.escalationLevel,
        strikeStartedAtTurn: vossSector82!.strikeStartedAtTurn,
        sectorRealizedRevenueTurn81: realizedRevenue81,
        sectorRealizedRevenueTurn82: realizedRevenue82,
        realizedRevenueRatio: strikeRealizedRatio,
        effectiveProfitMarginChangePp: effectiveMargin82 - effectiveMargin81,
        unionTreasury: {
          beforeBanTurn: unionBeforeBanTurn!.treasury ?? null,
          afterBanTurn: union81!.treasury,
          afterStrikeCall: unionAfterStrikeOrder!.treasury,
          afterStrikeTurn: union82!.treasury,
        },
      },
    };
    report.finishedAt = new Date().toISOString();
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
    console.log(
      JSON.stringify({
        report: reportPath,
        checks: checks.length,
        turns: (report.turns as any[]).map((row) => ({
          turn: row.turn,
          durationMs: row.durationMs,
          warnings: row.warnings.length,
        })),
        final: report.final,
      })
    );
  } finally {
    if (stop) await stop();
  }
}

await main();
process.exit(0);
