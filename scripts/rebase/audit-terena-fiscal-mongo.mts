import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { MongoClient } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";
import { buildCountryReadinessReport } from "../../src/lib/admin/countryReadinessReport";
import {
  sovereignClaimCashShortfall,
  treasuryCashBridge,
} from "../../src/lib/budget/rules/treasuryCashBridge";

const [targetArg, openingArg] = process.argv.slice(2);
const database = targetArg?.replace(/^--database=/, "");
const openingDatabase = openingArg?.replace(/^--opening-database=/, "");
assert.match(targetArg ?? "", /^--database=lorsain-2-dev-terena-processing-[a-z0-9-]+$/);
assert.match(openingArg ?? "", /^--opening-database=lorsain-2-dev-terena-opening-[a-z0-9-]+$/);
assert.equal(process.argv.slice(2).length, 2);
const client = new MongoClient(localMongoTarget(database!), { serverSelectionTimeoutMS: 5000 });
try {
  await client.connect();
  assertLocalReplicaPrimary(await client.db("admin").command({ hello: 1 }));
  const db = client.db(database);
  const opening = client.db(openingDatabase);
  const state = await db.collection("gameState").findOne({ _id: "current" } as never);
  assert.equal(state?.isActive, false, "Audit requires a paused target");
  const [before, budget, openingBudget, moves, taxes, issuance, maturities, bonds, configs] =
    await Promise.all([
      opening.collection("gameState").findOne({ _id: "current" } as never),
      db.collection("federalBudget").findOne({ _id: "TER" } as never),
      opening.collection("federalBudget").findOne({ _id: "TER" } as never),
      db
        .collection("bankMoneyMoves")
        .aggregate<{ _id: string; amountLocal: number; count: number }>([
          { $unwind: "$legs" },
          {
            $match: {
              "legs.collection": "federalBudget",
              "legs.path": "treasuryCashLocal",
              "legs.filter._id": "TER",
              "legs.applied": true,
            },
          },
          {
            $group: {
              _id: "$kind",
              count: { $sum: 1 },
              amountLocal: {
                $sum: {
                  $cond: [
                    { $eq: ["$legs.kind", "debit"] },
                    { $multiply: ["$legs.amount", -1] },
                    "$legs.amount",
                  ],
                },
              },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray(),
      db
        .collection("ledgerEntries")
        .aggregate<{ _id: null; amountLocal: number }>([
          { $match: { txType: "corp_tax_paid", emitSite: "corporation/corporateTaxPriority" } },
          { $unwind: "$legs" },
          { $match: { "legs.account": "government_cash:TER:TRN", "legs.role": "primary" } },
          { $group: { _id: null, amountLocal: { $sum: "$legs.amount" } } },
        ])
        .toArray(),
      db
        .collection("financialTxLog")
        .find(
          { type: "gov_bond_issuance", countryId: "TER" },
          { projection: { turn: 1, amount: 1, meta: 1 } }
        )
        .sort({ turn: 1, _id: 1 })
        .toArray(),
      db
        .collection("financialTxLog")
        .find(
          { type: "gov_bond_maturity_payment", countryId: "TER" },
          { projection: { turn: 1, amount: 1, meta: 1 } }
        )
        .sort({ turn: 1, _id: 1 })
        .toArray(),
      db
        .collection("bonds")
        .find(
          { issuerType: "sovereign", countryId: "TER" },
          {
            projection: {
              totalIssued: 1,
              matured: 1,
              defaulted: 1,
              maturityTurn: 1,
              issuedAtTurn: 1,
              centralBankHoldings: 1,
              publicFloat: 1,
              sovereignMaturityClaim: 1,
            },
          }
        )
        .sort({ maturityTurn: 1, _id: 1 })
        .toArray(),
      db
        .collection("gameConfig")
        .findOne({}, { projection: { fiscalScaleStage: 1, ledgerShadowEnabled: 1 } }),
    ]);
  assert.equal(before?.currentTurn, 1);
  assert.equal(before?.isActive, false);
  assert.ok(budget && openingBudget && state);
  assert.equal(state.preset, "2028-default");
  assert.equal(before?.preset, "2028-default");
  for (const fiscal of [budget, openingBudget]) {
    assert.equal(fiscal.countryId, "TER");
    assert.equal(fiscal.currencyCode, "TRN");
  }
  const cash = treasuryCashBridge({
    openingCashLocal: openingBudget.treasuryCashLocal,
    closingCashLocal: budget.treasuryCashLocal,
    movements: [
      ...moves.map((row) => ({ source: row._id, amountLocal: row.amountLocal })),
      { source: "settled corporate tax", amountLocal: taxes[0]?.amountLocal ?? 0 },
    ],
  });
  assert.ok(cash.reconciled, `Unexplained treasury cash: ${cash.unexplainedLocal}`);
  const outstandingFaceLocal = bonds
    .filter((bond) => !bond.matured && !bond.defaulted)
    .reduce((sum, bond) => sum + bond.totalIssued, 0);
  assert.equal(outstandingFaceLocal, budget.debt.principal);
  const unpaidMaturities = bonds
    .filter((bond) => !bond.matured && !bond.defaulted && bond.maturityTurn <= state.currentTurn)
    .map((bond) => ({
      bondId: String(bond._id),
      dueTurn: bond.maturityTurn,
      faceLocal: bond.totalIssued,
      claim: bond.sovereignMaturityClaim ?? null,
      unfundedClaimLocal: bond.sovereignMaturityClaim
        ? sovereignClaimCashShortfall(bond.sovereignMaturityClaim)
        : null,
    }));
  const grossIssuanceLocal = issuance.reduce((sum, row) => sum + row.amount, 0);
  assert.equal(
    openingBudget.debt.principal +
      grossIssuanceLocal +
      maturities.reduce((sum, row) => sum + row.amount, 0),
    outstandingFaceLocal,
    "Opening debt, native issuance and retired face must reconcile independently of cash"
  );
  const cashIssuanceLocal = moves
    .filter((row) => row._id === "sovereign_primary_placement")
    .reduce((sum, row) => sum + row.amountLocal, 0);
  const fundingReceipts = await db
    .collection("bankMoneyMoves")
    .find(
      { _id: { $in: issuance.map((row) => row.meta.settlementKey) } },
      { projection: { kind: 1, status: 1, turn: 1, legs: 1 } }
    )
    .toArray();
  assert.equal(
    fundingReceipts.length,
    issuance.length,
    "Every issuance needs its native settlement receipt"
  );
  assert.ok(
    fundingReceipts.every(
      (row) =>
        row.status === "applied" && row.legs.every((leg: { applied: boolean }) => leg.applied)
    )
  );
  const fundingLegs = fundingReceipts.flatMap((row) => row.legs);
  const fundedPoolDebitLocal = fundingLegs
    .filter(
      (leg) =>
        leg.kind === "debit" &&
        leg.collection === "bondMarketPools" &&
        leg.filter._id === "TRN" &&
        leg.path === "cashLocal"
    )
    .reduce((sum, leg) => sum + leg.amount, 0);
  const fundedEscrowCreditLocal = fundingLegs
    .filter(
      (leg) =>
        leg.kind === "credit" &&
        leg.collection === "bonds" &&
        leg.path === "sovereignMaturityClaim.escrowLocal"
    )
    .reduce((sum, leg) => sum + leg.amount, 0);
  assert.equal(
    fundedPoolDebitLocal,
    grossIssuanceLocal,
    "Issuance must be funded by the native pool"
  );
  assert.equal(fundedEscrowCreditLocal + cashIssuanceLocal, grossIssuanceLocal);
  const report = {
    database,
    openingDatabase,
    auditedSourceRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    mode: "Read-only persisted cash and liability audit; no turn execution or settlement",
    turn: state.currentTurn,
    currencyCode: "TRN",
    cash,
    shadowAccrual: budget.treasuryAccrual,
    shadowBalanceLocal: budget.treasuryBalance,
    fiscalScaleStage: configs?.fiscalScaleStage ?? 0,
    countryDataReadiness: await buildCountryReadinessReport(db, "TER", "2028-default"),
    debt: {
      openingFaceLocal: openingBudget.debt.principal,
      outstandingFaceLocal,
      grossIssuanceLocal,
      cashIssuanceLocal,
      issuanceRoutedOutsideTreasuryLocal: grossIssuanceLocal - cashIssuanceLocal,
      fundedPoolDebitLocal,
      fundedEscrowCreditLocal,
      fundingReceipts,
      issuance,
      maturities,
      unpaidMaturities,
      upcomingMaturities: bonds.filter(
        (bond) =>
          !bond.matured &&
          !bond.defaulted &&
          bond.maturityTurn > state.currentTurn &&
          bond.maturityTurn <= state.currentTurn + 12
      ),
    },
    sustainableContinuationQualified: false,
    limitations: [
      "Shadow revenue and primary spending are not settled treasury cash.",
      "Applied journal legs and the corporate-tax witness reconcile cash; mirrored ledger legs and financial-log amounts cannot be summed indiscriminately.",
      "Outstanding liabilities include unpaid claims. Integrity acceptance does not establish solvency or lawful future appropriations.",
      "Opening counterpart and complete appropriation authorization remain separate qualifications.",
    ],
  };
  assert.deepEqual(await db.collection("gameState").findOne({ _id: "current" } as never), state);
  assert.deepEqual(
    await opening.collection("gameState").findOne({ _id: "current" } as never),
    before
  );
  const path = `.cache/${database}-fiscal-audit.json`;
  writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    JSON.stringify({
      path,
      reconciled: cash.reconciled,
      unpaidMaturities: unpaidMaturities.length,
      outstandingFaceLocal,
    })
  );
} finally {
  await client.close();
}
