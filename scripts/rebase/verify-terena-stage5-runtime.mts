import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { MongoClient } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

/**
 * Stage 5 economic runtime verification on an existing isolated Internal Alpha
 * clone. The target must start with the alpha prefix; preserved worlds are
 * never reset, modified, or advanced.
 */
async function main() {
  const [arg, ...extra] = process.argv.slice(2);
  const database = arg?.replace(/^--database=/, "");
  const throughTurn = Number(
    extra.find((value) => value.startsWith("--through-turn="))?.split("=")[1] ?? "97"
  );
  const maxTurnsPerInvocation = Number(
    extra.find((value) => value.startsWith("--max-turns="))?.split("=")[1] ?? "128"
  );
  const reportPath =
    extra.find((value) => value.startsWith("--report="))?.replace(/^--report=/, "") ??
    `docs/rebase/evidence/terena-stage5-runtime-${database}.json`;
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
    scope: "Stage 5 economic native-turn verification on an isolated Internal Alpha clone",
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
    const { bondsCollection } = await import("../../src/lib/db/repositories/bonds");
    const { sovereignCrisisDecisionsCollection } =
      await import("../../src/lib/db/repositories/sovereignCrisisDecisions");
    const { newsPostsCollection } = await import("../../src/lib/db/repositories/newsPosts");

    const until = async () => {
      await drainDeferredTurnWork();
      const deadline = Date.now() + 60_000;
      while (globalThis._ahdPostTurnScansRunning && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 100));
      assert.notEqual(globalThis._ahdPostTurnScansRunning, true, "Post-turn scans did not finish");
    };
    const readSummary = async (turn: number) => {
      const [budget, overdue, decisions, latestNews] = await Promise.all([
        federalBudgetCollection(db).findOne(
          { _id: "TER" },
          {
            projection: {
              treasuryCashLocal: 1,
              treasuryBalance: 1,
              gdp: 1,
              debt: 1,
              creditRating: 1,
              sovereignCrisisState: 1,
              crisisChoice: 1,
              lastDefaultTurn: 1,
              failedAuctionConsecutiveCount: 1,
              "economicFactors.inflationRate": 1,
              "revenue.total": 1,
              "spending.total": 1,
              "spending.debtInterest": 1,
              sovereignPaymentDistress: 1,
            },
          }
        ),
        bondsCollection(db)
          .find(
            {
              countryId: "TER",
              issuerType: "sovereign",
              matured: { $ne: true },
              defaulted: { $ne: true },
              maturityTurn: { $lte: turn },
            },
            { projection: { maturityTurn: 1, sovereignMaturityClaim: 1 } }
          )
          .toArray(),
        sovereignCrisisDecisionsCollection(db)
          .find({ countryCode: "TER" })
          .sort({ firedAtTurn: -1 })
          .limit(3)
          .toArray(),
        newsPostsCollection(db)
          .find({ category: "sovereign" })
          .sort({ createdAt: -1 })
          .limit(5)
          .toArray()
          .catch(() => []),
      ]);
      return {
        budget,
        overdueBonds: overdue.map((bond) => ({
          dueTurn: bond.maturityTurn,
          claimId: bond.sovereignMaturityClaim?.id ?? null,
          escrowLocal: bond.sovereignMaturityClaim?.escrowLocal ?? 0,
          amountLocal: bond.sovereignMaturityClaim?.amountLocal ?? 0,
        })),
        decisions: decisions.map((decision) => ({
          id: String(decision._id),
          state: decision.state,
          choice: decision.executiveChoice,
          firedAtTurn: decision.firedAtTurn,
          resolvedReason: decision.resolvedReason,
          phases: (decision.legislativePhases ?? []).map((phase) => ({
            chamberKey: phase.chamberKey,
            endsOnTurn: phase.endsOnTurn,
            outcome: phase.outcome,
            votesFor: phase.votesFor,
            votesAgainst: phase.votesAgainst,
          })),
        })),
        latestNews: latestNews.map((row) => ({ at: row.createdAt, content: row.content })),
      };
    };

    const state = await gameStateCollection(db).findOne({ _id: "current" });
    if (!state) throw new Error("No game state");
    const before = await readSummary(state.currentTurn);
    report.before = before;
    report.startingTurn = state.currentTurn;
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
      const after = await readSummary(result.turn);
      row.after = after;
      report.latest = after;
      const refreshedState = await gameStateCollection(db).findOne({ _id: "current" });
      if (refreshedState) Object.assign(state, refreshedState);
      console.log(
        JSON.stringify({
          turn: result.turn,
          durationMs,
          warnings: warnings.length,
          crisisState: after.budget?.sovereignCrisisState,
          distress: after.budget?.sovereignPaymentDistress?.status ?? null,
          debtPrincipal: after.budget?.debt?.principal,
          treasuryCash: after.budget?.treasuryCashLocal,
          overdueBonds: after.overdueBonds.length,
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
