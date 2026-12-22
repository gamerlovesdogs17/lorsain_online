/**
 * Read-only financial settlement and economic conservation verification.
 *
 * Reads applied native bank money moves, background cycle summaries and the
 * persisted sector/bank books. It never writes to the database.
 *
 * Usage:
 *   node --import tsx scripts/rebase/verify-terena-stage55-settlement.mts \
 *     --database=lorsain-2-dev-terena-processing-internal-alpha-s55d-20261222 \
 *     --report=docs/rebase/evidence/terena-stage55-settlement-s55d.json
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { MongoClient, type Db, type Document } from "mongodb";

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith("--"))
    .map((arg) => {
      const index = arg.indexOf("=");
      return index === -1 ? [arg.slice(2), "true"] : [arg.slice(2, index), arg.slice(index + 1)];
    })
);
const databases = String(args.database ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const mongoBase = process.env.STAGE55_MONGO_BASE ?? "mongodb://127.0.0.1:27018";
if (databases.length === 0) throw new Error("Pass at least one --database=<name> argument");
for (const name of databases) {
  if (!/^lorsain-(?:2-dev|dev)-terena-processing-internal-alpha-[a-z0-9-]+$/.test(name))
    throw new Error(`Refusing non-internal-alpha database: ${name}`);
}

const tolerance = (value: number) => Math.max(0.05, Math.abs(value) * 1e-9);
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
const anchorOf = (leg: Document): number => {
  const amount = Number(leg.amount ?? 0);
  const rating = Number(leg.valuation?.localPerAnchor ?? 1);
  return rating > 0 ? amount / rating : amount;
};
const sumLegs = (legs: readonly Document[], kind: "debit" | "credit", anchor: boolean) =>
  legs
    .filter((leg) => leg.kind === kind)
    .reduce((total, leg) => total + (anchor ? anchorOf(leg) : Number(leg.amount ?? 0)), 0);

interface Check {
  name: string;
  ok: boolean;
  detail: Record<string, unknown>;
}

async function inspectDatabase(client: MongoClient, dbName: string) {
  const db: Db = client.db(dbName);
  const moves = db.collection<Document>("bankMoneyMoves");
  const checks: Check[] = [];
  const state = await db.collection<Document>("gameState").findOne({ _id: "current" as never });
  const book = await db
    .collection<Document>("backgroundEconomyBooks")
    .findOne({ _id: "TER" as never });
  const sectors = await db
    .collection<Document>("backgroundBusinessSectors")
    .find({ countryId: "TER" })
    .toArray();
  const cycles = await moves.find({ kind: "terena_background_cycle" }).sort({ turn: 1 }).toArray();
  const cycleByTurn = new Map<number, { summary: Document; journalTurn: number }>();
  for (const cycle of cycles) {
    const raw = cycle.event?.meta?.summaryJson;
    if (typeof raw !== "string") continue;
    cycleByTurn.set(Number(cycle.turn), {
      summary: JSON.parse(raw) as Document,
      journalTurn: Number(cycle.turn),
    });
  }
  const sortedCycles = [...cycleByTurn.entries()].sort((a, b) => a[0] - b[0]);
  const summaryOf = (turn: number) => cycleByTurn.get(turn)?.summary;
  const applied = await moves.find({ status: "applied" }).toArray();
  const byKind = new Map<string, Document[]>();
  for (const move of applied) {
    const kind = String(move.kind ?? "");
    const rows = byKind.get(kind) ?? [];
    rows.push(move);
    byKind.set(kind, rows);
  }

  // 1. Anchor-normalized conservation for sovereign settlement moves.
  const sovereignKinds = [
    "sovereign_coupon_funded_batch_payout",
    "sovereign_coupon_funded_payout",
    "sovereign_maturity_payout",
    "sovereign_maturity_funding",
    "sovereign_primary_placement",
    "sovereign_maturity_default",
  ];
  const conservationByKind: Record<string, unknown> = {};
  let sovereignConservationOk = true;
  for (const kind of sovereignKinds) {
    const rows = byKind.get(kind) ?? [];
    if (rows.length === 0) continue;
    let worst = 0;
    let debitAnchor = 0;
    let creditAnchor = 0;
    let debitLocal = 0;
    let creditLocal = 0;
    for (const move of rows) {
      const legs = (move.legs ?? []) as Document[];
      const debit = sumLegs(legs, "debit", true);
      const credit = sumLegs(legs, "credit", true);
      worst = Math.max(worst, Math.abs(debit - credit));
      debitAnchor += debit;
      creditAnchor += credit;
      debitLocal += sumLegs(legs, "debit", false);
      creditLocal += sumLegs(legs, "credit", false);
    }
    const ok = worst <= 0.05;
    if (!ok) sovereignConservationOk = false;
    conservationByKind[kind] = {
      moves: rows.length,
      turns: [
        Math.min(...rows.map((row) => Number(row.turn ?? 0))),
        Math.max(...rows.map((row) => Number(row.turn ?? 0))),
      ],
      debitAnchor: round(debitAnchor),
      creditAnchor: round(creditAnchor),
      worstAnchorGap: round(worst, 4),
      debitLocalAmount: round(debitLocal),
      creditLocalAmount: round(creditLocal),
      ok,
    };
  }
  checks.push({
    name: "sovereign-moves-anchor-conservation",
    ok: sovereignConservationOk,
    detail: conservationByKind,
  });

  // 2. Coupon settlement and background-bank coupon income reconciliation.
  const couponMoves = [
    ...(byKind.get("sovereign_coupon_funded_batch_payout") ?? []),
    ...(byKind.get("sovereign_coupon_funded_payout") ?? []),
  ];
  const couponByTurn = new Map<number, Document>();
  for (const move of couponMoves) couponByTurn.set(Number(move.turn), move);
  const couponPoolCreditOf = (move: Document | undefined) =>
    ((move?.legs ?? []) as Document[])
      .filter(
        (leg) =>
          leg.kind === "credit" &&
          leg.collection === "bondMarketPools" &&
          leg.path === "cashLocal" &&
          String(leg.filter?._id ?? "TRN") === "TRN"
      )
      .reduce((total, leg) => total + Number(leg.amount ?? 0), 0);
  const couponRecon: Array<Record<string, number>> = [];
  let couponReconOk = true;
  let couponReconCount = 0;
  let couponIncomeTotal = 0;
  let couponPriorPoolTotal = 0;
  for (const [cycleTurn, entry] of sortedCycles) {
    const income = Number(entry.summary.sovereignCouponIncomeLocal ?? 0);
    const poolCredit = couponPoolCreditOf(couponByTurn.get(cycleTurn - 1));
    if (income === 0 && poolCredit === 0) continue;
    if (income > 0) couponReconCount += 1;
    couponIncomeTotal += income;
    couponPriorPoolTotal += poolCredit;
    const gap = Math.abs(income - poolCredit);
    if (gap > tolerance(Math.max(income, poolCredit))) {
      couponReconOk = false;
      couponRecon.push({
        cycleTurn,
        income: round(income),
        priorTurnPoolCredit: round(poolCredit),
        gap: round(gap),
      });
    }
  }
  const totalCouponPoolCredit = couponMoves.reduce(
    (total, move) => total + couponPoolCreditOf(move),
    0
  );
  // A turn's payout is booked by the next turn's cycle. Moves without a following cycle are pending.
  const unprocessedCouponMoves = couponMoves
    .filter((move) => !cycleByTurn.has(Number(move.turn) + 1))
    .sort((a, b) => Number(a.turn) - Number(b.turn));
  const unprocessedCouponPoolCredit = unprocessedCouponMoves.reduce(
    (total, move) => total + couponPoolCreditOf(move),
    0
  );
  const couponTotalGap = Math.abs(
    couponIncomeTotal + unprocessedCouponPoolCredit - totalCouponPoolCredit
  );
  const couponTotalReconOk = couponTotalGap <= tolerance(totalCouponPoolCredit);
  checks.push({
    name: "coupon-settlement-reconciles-background-bank-income",
    ok: couponReconOk && couponTotalReconOk,
    detail: {
      couponMoves: couponMoves.length,
      couponsPaidLocal: round(
        conservationByKind["sovereign_coupon_funded_batch_payout"]
          ? (
              conservationByKind["sovereign_coupon_funded_batch_payout"] as {
                debitLocalAmount: number;
              }
            ).debitLocalAmount
          : 0
      ),
      cyclesWithCouponIncome: couponReconCount,
      backgroundBankCouponIncomeLocal: round(couponIncomeTotal),
      priorTurnPoolCreditsLocal: round(couponPriorPoolTotal),
      totalPoolCreditAllMovesLocal: round(totalCouponPoolCredit),
      unprocessedPayoutTurns: unprocessedCouponMoves.map((move) => Number(move.turn)),
      unprocessedPoolCreditLocal: round(unprocessedCouponPoolCredit),
      couponTotalGapLocal: round(couponTotalGap),
      couponTotalReconOk,
      unexplainedGaps: couponRecon.slice(0, 10),
    },
  });

  // 3. Principal repayment through funded maturity escrow.
  const maturityPayouts = byKind.get("sovereign_maturity_payout") ?? [];
  const maturityFunding = byKind.get("sovereign_maturity_funding") ?? [];
  const maturityPayoutAnchor = maturityPayouts.reduce(
    (total, move) => total + sumLegs((move.legs ?? []) as Document[], "debit", true),
    0
  );
  const maturityFundingAnchor = maturityFunding.reduce(
    (total, move) => total + sumLegs((move.legs ?? []) as Document[], "debit", true),
    0
  );
  const maturityFundingLegsOk = maturityFunding.every((move) => {
    const legs = (move.legs ?? []) as Document[];
    const debits = legs.filter((leg) => leg.kind === "debit");
    const credits = legs.filter((leg) => leg.kind === "credit");
    return (
      debits.length > 0 &&
      credits.length > 0 &&
      debits.every(
        (leg) => leg.collection === "federalBudget" && leg.path === "treasuryCashLocal"
      ) &&
      credits.every(
        (leg) => leg.collection === "bonds" && leg.path === "sovereignMaturityClaim.escrowLocal"
      ) &&
      Math.abs(sumLegs(legs, "debit", true) - sumLegs(legs, "credit", true)) <= 0.05
    );
  });
  const maturityPayoutLegsOk = maturityPayouts.every((move) => {
    const legs = (move.legs ?? []) as Document[];
    const debits = legs.filter((leg) => leg.kind === "debit");
    const credits = legs.filter((leg) => leg.kind === "credit");
    return (
      debits.length > 0 &&
      credits.length > 0 &&
      debits.every(
        (leg) => leg.collection === "bonds" && leg.path === "sovereignMaturityClaim.escrowLocal"
      ) &&
      Math.abs(sumLegs(legs, "debit", true) - sumLegs(legs, "credit", true)) <= 0.05
    );
  });
  const maturityFundingByTurn = new Map<number, number>();
  for (const move of maturityFunding) {
    const turn = Number(move.turn);
    maturityFundingByTurn.set(
      turn,
      (maturityFundingByTurn.get(turn) ?? 0) +
        sumLegs((move.legs ?? []) as Document[], "debit", true)
    );
  }
  const maturityPayoutByTurn = new Map<number, number>();
  for (const move of maturityPayouts) {
    const turn = Number(move.turn);
    maturityPayoutByTurn.set(
      turn,
      (maturityPayoutByTurn.get(turn) ?? 0) +
        sumLegs((move.legs ?? []) as Document[], "debit", true)
    );
  }
  const maturityTurns = [
    ...new Set([...maturityFundingByTurn.keys(), ...maturityPayoutByTurn.keys()]),
  ].sort((a, b) => a - b);
  const maturityByTurnOk = maturityTurns.every(
    (turn) =>
      Math.abs((maturityFundingByTurn.get(turn) ?? 0) - (maturityPayoutByTurn.get(turn) ?? 0)) <=
      tolerance(maturityFundingByTurn.get(turn) ?? 0)
  );
  const principalCycles = sortedCycles.filter(
    ([, entry]) => Number(entry.summary.sovereignPrincipalReceiptsLocal ?? 0) > 0
  );
  const principalCycleRows = principalCycles.map(([turn, entry]) => {
    const payout = maturityPayoutByTurn.get(turn - 1) ?? 0;
    const booked = Number(entry.summary.sovereignPrincipalReceiptsLocal ?? 0);
    return {
      turn,
      backgroundPrincipalReceiptsLocal: round(booked),
      priorTurnMaturityPayoutAnchor: round(payout),
      gapLocal: round(Math.abs(booked - payout)),
    };
  });
  const principalCyclesOk = principalCycleRows.every(
    (row) =>
      row.gapLocal <=
      tolerance(Math.max(row.backgroundPrincipalReceiptsLocal, row.priorTurnMaturityPayoutAnchor))
  );
  const fundingMatchesPayout =
    Math.abs(maturityFundingAnchor - maturityPayoutAnchor) <=
      tolerance(Math.max(maturityFundingAnchor, maturityPayoutAnchor)) &&
    maturityFunding.length === maturityPayouts.length;
  checks.push({
    name: "principal-repayment-funded-from-treasury-escrow",
    ok:
      maturityFundingLegsOk &&
      maturityPayoutLegsOk &&
      fundingMatchesPayout &&
      maturityByTurnOk &&
      principalCyclesOk,
    detail: {
      payoutMoves: maturityPayouts.length,
      payoutTurns: maturityPayouts.map((move) => Number(move.turn)),
      principalPaidLocal: round(
        maturityPayouts.reduce(
          (total, move) => total + sumLegs((move.legs ?? []) as Document[], "debit", false),
          0
        )
      ),
      principalPaidAnchor: round(maturityPayoutAnchor),
      fundingMoves: maturityFunding.length,
      fundingTreasuryDebitAnchor: round(maturityFundingAnchor),
      fundingMatchesPayout,
      maturityFundingLegsOk,
      maturityPayoutLegsOk,
      maturityByTurnOk,
      fundingByTurnAnchor: Object.fromEntries(maturityFundingByTurn),
      payoutByTurnAnchor: Object.fromEntries(maturityPayoutByTurn),
      payeeCollections: [
        ...new Set(
          maturityPayouts.flatMap((move) =>
            ((move.legs ?? []) as Document[])
              .filter((leg) => leg.kind === "credit")
              .map((leg) => String(leg.collection))
          )
        ),
      ],
      principalCyclesOk,
      backgroundPrincipalReceiptCycles: principalCycleRows,
    },
  });

  // 4. Bond purchases (primary placements and refunding) and custody recognition.
  const placements = byKind.get("sovereign_primary_placement") ?? [];
  const placementTurnTotals = new Map<number, number>();
  for (const move of placements) {
    const turn = Number(move.turn);
    placementTurnTotals.set(
      turn,
      (placementTurnTotals.get(turn) ?? 0) +
        sumLegs((move.legs ?? []) as Document[], "debit", false)
    );
  }
  const placementRows = placements.map((move) => {
    const legs = (move.legs ?? []) as Document[];
    const debit = sumLegs(legs, "debit", false);
    const credits = legs.filter((leg) => leg.kind === "credit");
    const creditCollections = [...new Set(credits.map((leg) => String(leg.collection)))];
    return {
      turn: Number(move.turn),
      amountLocal: round(debit),
      creditCollections,
      refunding: creditCollections.includes("bonds"),
    };
  });
  const purchaseTurnRows = [...placementTurnTotals.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([turn, placementLocal]) => {
      const nextCycle = summaryOf(turn + 1);
      const cyclePurchases = Number(nextCycle?.sovereignPurchasesLocal ?? 0);
      return {
        turn,
        placementLocal: round(placementLocal),
        nextCyclePurchasesLocal: round(cyclePurchases),
        ratioToPlacement: placementLocal > 0 ? round(cyclePurchases / placementLocal, 6) : null,
      };
    });
  const purchaseRatiosOk = purchaseTurnRows.every(
    (row) => row.ratioToPlacement === null || Math.abs(row.ratioToPlacement - 1) <= 0.01
  );
  checks.push({
    name: "bond-purchases-custody-recognised",
    ok:
      placements.every((move) => {
        const legs = (move.legs ?? []) as Document[];
        return (
          Math.abs(sumLegs(legs, "debit", true) - sumLegs(legs, "credit", true)) <= 0.05 &&
          !legs.some((leg) => leg.kind === "debit" && leg.collection !== "bondMarketPools")
        );
      }) && purchaseRatiosOk,
    detail: {
      placementMoves: placementRows.length,
      totalPlacementsLocal: round(placementRows.reduce((total, row) => total + row.amountLocal, 0)),
      newMoneyPlacementsLocal: round(
        placementRows
          .filter((row) => !row.refunding)
          .reduce((total, row) => total + row.amountLocal, 0)
      ),
      refundingPlacementsLocal: round(
        placementRows
          .filter((row) => row.refunding)
          .reduce((total, row) => total + row.amountLocal, 0)
      ),
      placements: placementRows,
      cycleCustodyRecognitionByPlacementTurn: purchaseTurnRows,
    },
  });

  // 5. Restructuring losses and bank balance-sheet identity.
  const identityFailures: Array<Record<string, number>> = [];
  for (const [turn, entry] of sortedCycles) {
    const summary = entry.summary;
    const assets = Number(summary.bankAssetsLocal ?? 0);
    const liabilities = Number(summary.bankLiabilitiesLocal ?? 0);
    const equity = Number(summary.bankEquityLocal ?? 0);
    if (!(assets > 0) || !Number.isFinite(equity)) continue;
    const gap = Math.abs(assets - (liabilities + equity));
    if (gap > Math.max(1, tolerance(assets))) {
      identityFailures.push({
        turn,
        assets: round(assets),
        liabilities: round(liabilities),
        equity: round(equity),
        gap: round(gap),
      });
    }
  }
  const restructuringCycles = sortedCycles
    .map(([turn, entry], index) => {
      const prior = index > 0 ? sortedCycles[index - 1][1].summary : undefined;
      return {
        turn,
        writeDownRaw: Number(entry.summary.sovereignWriteDownLocal ?? 0),
        equityRaw: Number(entry.summary.bankEquityLocal ?? 0),
        assetsRaw: Number(entry.summary.bankAssetsLocal ?? 0),
        priorEquityRaw: prior ? Number(prior.bankEquityLocal ?? 0) : null,
        priorAssetsRaw: prior ? Number(prior.bankAssetsLocal ?? 0) : null,
        entry,
      };
    })
    .filter((row) => row.writeDownRaw > 1e8)
    .map((row) => ({
      turn: row.turn,
      writeDownLocal: round(row.writeDownRaw),
      bankEquityLocal: round(row.equityRaw),
      bankAssetsLocal: round(row.assetsRaw),
      bankLiabilitiesLocal: round(Number(row.entry.summary.bankLiabilitiesLocal ?? 0)),
      priorBankEquityLocal: row.priorEquityRaw === null ? null : round(row.priorEquityRaw),
      bankEquityChangeLocal:
        row.priorEquityRaw === null ? null : round(row.equityRaw - row.priorEquityRaw),
      bankAssetsChangeLocal:
        row.priorAssetsRaw === null ? null : round(row.assetsRaw - row.priorAssetsRaw),
      reserveRatio: round(Number(row.entry.summary.reserveRatio ?? 0), 6),
      capitalRatio: round(Number(row.entry.summary.capitalRatio ?? 0), 6),
      _writeDownRaw: row.writeDownRaw,
      _priorAssetsRaw: row.priorAssetsRaw,
      _equityChangeRaw: row.priorEquityRaw === null ? null : row.equityRaw - row.priorEquityRaw,
      _assetsChangeRaw: row.priorAssetsRaw === null ? null : row.assetsRaw - row.priorAssetsRaw,
    }));
  // Write-downs at least 5 percent of prior assets must dominate that cycle's equity and asset move.
  const substantialWriteDownOk = restructuringCycles
    .filter((row) => row.priorBankEquityLocal !== null && row._writeDownRaw >= 1e9)
    .filter((row) => {
      const priorAssets = Number(row._priorAssetsRaw ?? 0);
      return priorAssets > 0 && row._writeDownRaw >= priorAssets * 0.05;
    })
    .every(
      (row) =>
        row._equityChangeRaw !== null &&
        row._assetsChangeRaw !== null &&
        row._equityChangeRaw <= -row._writeDownRaw * 0.9 &&
        row._assetsChangeRaw <= -row._writeDownRaw * 0.9 &&
        Math.abs(row._equityChangeRaw + row._writeDownRaw) <= row._writeDownRaw * 0.05
    );
  for (const row of restructuringCycles) {
    delete (row as Record<string, unknown>)._writeDownRaw;
    delete (row as Record<string, unknown>)._priorAssetsRaw;
    delete (row as Record<string, unknown>)._equityChangeRaw;
    delete (row as Record<string, unknown>)._assetsChangeRaw;
  }
  const haircutBonds = await db
    .collection<Document>("bonds")
    .find({ countryId: "TER", restructureHaircutPercent: { $gt: 0 } })
    .project({ _id: 1, faceValue: 1, publicFloat: 1, restructureHaircutPercent: 1 })
    .toArray();
  const haircuts = [...new Set(haircutBonds.map((bond) => Number(bond.restructureHaircutPercent)))];
  const crisisDecisions = await db
    .collection<Document>("sovereignCrisisDecisions")
    .find({ countryId: "TER" })
    .project({ _id: 1, turn: 1, decision: 1, resolution: 1, kind: 1, choice: 1 })
    .limit(10)
    .toArray();
  const totalWriteDownLocal = restructuringCycles.reduce(
    (total, row) => total + row.writeDownLocal,
    0
  );
  checks.push({
    name: "restructuring-loss-recognised-and-bank-identity",
    ok:
      identityFailures.length === 0 &&
      restructuringCycles.length > 0 &&
      haircuts.length > 0 &&
      substantialWriteDownOk,
    detail: {
      bankIdentityFailures: identityFailures.slice(0, 5),
      cyclesCheckedForIdentity: sortedCycles.length,
      substantialWriteDownOk,
      restructuringCycles,
      totalSovereignWriteDownLocal: round(totalWriteDownLocal),
      nativeBondsWithHaircut: haircutBonds.length,
      haircutPercentages: haircuts,
      crisisDecisionRecords: crisisDecisions.length,
      firstRestructuringEquity: restructuringCycles[0]?.bankEquityLocal ?? null,
      lastRestructuringEquity: restructuringCycles.at(-1)?.bankEquityLocal ?? null,
    },
  });

  // 6. Impaired credit recovery and business exits.
  const recoveryCycles = sortedCycles
    .filter(([, entry]) => Number(entry.summary.recoveriesLocal ?? 0) > 0)
    .map(([turn, entry]) => ({
      turn,
      recoveriesLocal: round(Number(entry.summary.recoveriesLocal ?? 0)),
      restructuringsLocal: Number(entry.summary.restructuringsLocal ?? 0),
      legalForgivenessLocal: round(Number(entry.summary.legalForgivenessLocal ?? 0)),
      bankEquityLocal: round(Number(entry.summary.bankEquityLocal ?? 0)),
      bankAssetsLocal: round(Number(entry.summary.bankAssetsLocal ?? 0)),
      bankLiabilitiesLocal: round(Number(entry.summary.bankLiabilitiesLocal ?? 0)),
      reserveRatio: round(Number(entry.summary.reserveRatio ?? 0), 6),
      capitalRatio: round(Number(entry.summary.capitalRatio ?? 0), 6),
    }));
  const restructuringEventCycles = sortedCycles
    .filter(([, entry]) => Number(entry.summary.restructuringsLocal ?? 0) > 0)
    .map(([turn, entry]) => ({
      turn,
      restructuringsLocal: Number(entry.summary.restructuringsLocal ?? 0),
      legalForgivenessLocal: round(Number(entry.summary.legalForgivenessLocal ?? 0)),
      defaultedSectors: (entry.summary.defaultedSectors ?? []) as string[],
    }));
  const exitCycles = sortedCycles
    .filter(([, entry]) => Number(entry.summary.businessExitsLocal ?? 0) > 0)
    .map(([turn, entry]) => ({
      turn,
      businessExitsLocal: round(Number(entry.summary.businessExitsLocal ?? 0)),
      defaultedSectors: ((entry.summary.defaultedSectors ?? []) as string[]).length,
    }));
  const recoveryCyclesTotal = recoveryCycles.reduce((total, row) => total + row.recoveriesLocal, 0);
  const sectorRecoveriesTotal = sectors.reduce(
    (total, sector) => total + Number(sector.recoveriesCumulativeLocal ?? 0),
    0
  );
  const sectorRecoveringRows = sectors
    .filter((sector) => Number(sector.recoveriesCumulativeLocal ?? 0) > 0)
    .map((sector) => ({
      sectorType: String(sector.sectorType),
      loanStatus: String(sector.loanStatus),
      recoveriesCumulativeLocal: round(Number(sector.recoveriesCumulativeLocal ?? 0)),
      writtenOffClaimsLocal: round(Number(sector.writtenOffClaimsLocal ?? 0)),
      legalForgivenessLocal: round(Number(sector.legalForgivenessLocal ?? 0)),
      realizedLossesLocal: round(Number(sector.realizedLossesLocal ?? 0)),
      loansLocal: round(Number(sector.loansLocal ?? 0)),
      recoveringLoansLocal: round(Number(sector.recoveringLoansLocal ?? 0)),
      delinquentLoansLocal: round(Number(sector.delinquentLoansLocal ?? 0)),
    }));
  const sectorForgivenessTotal = sectors.reduce(
    (total, sector) => total + Number(sector.legalForgivenessLocal ?? 0),
    0
  );
  const recoveryCumulativeOk =
    Math.abs(recoveryCyclesTotal - sectorRecoveriesTotal) <=
    Math.max(1, recoveryCyclesTotal * 1e-6);
  const hasDistressEvents =
    recoveryCycles.length > 0 || restructuringEventCycles.length > 0 || exitCycles.length > 0;
  const allRecoveredPerforming =
    sectorRecoveringRows.length > 0 &&
    sectorRecoveringRows.every((row) => row.loanStatus.trim().toLowerCase() === "performing");
  const performingSectors = sectors.filter(
    (sector) => String(sector.loanStatus ?? "").toLowerCase() === "performing"
  ).length;
  const rehabilitationOk =
    !hasDistressEvents ||
    (recoveryCyclesTotal > 0 &&
      restructuringEventCycles.length > 0 &&
      exitCycles.length > 0 &&
      sectorRecoveringRows.length > 0 &&
      allRecoveredPerforming &&
      performingSectors === sectors.length);
  checks.push({
    name: "impaired-credit-recoveries-and-restructuring-events",
    ok: recoveryCumulativeOk && rehabilitationOk,
    detail: {
      recoveryCycles,
      recoveryTotalFromCyclesLocal: round(recoveryCyclesTotal),
      recoveryTotalFromSectorBooksLocal: round(sectorRecoveriesTotal),
      recoveryCumulativeOk,
      rehabilitationOk,
      sectorsWithRecoveries: sectorRecoveringRows.length,
      allRecoveredPerforming,
      performingSectors,
      totalSectors: sectors.length,
      sectorRows: sectorRecoveringRows,
      restructuringEvents: restructuringEventCycles,
      legalForgivenessFromSectorBooksLocal: round(sectorForgivenessTotal),
      exitCycles,
      latestBankEquityLocal: round(Number(book?.bank?.equityLocal ?? 0)),
      latestBankReservesLocal: round(Number(book?.bank?.reservesLocal ?? 0)),
      latestBankCapitalStanding: String(book?.bank?.capitalStanding ?? "unknown"),
      latestBankCapitalRatio: round(Number(book?.bank?.capitalRatio ?? 0), 6),
      latestBankReserveRatio: round(Number(book?.bank?.reserveRatio ?? 0), 6),
      latestCycleOriginationLocal: round(
        Number(sortedCycles.at(-1)?.[1].summary.businessOriginationLocal ?? 0)
      ),
      recapitalizationGateEnabledAtHost: false,
      recapitalizationGateKind: "depositor_to_equity",
    },
  });

  // 7. Intermediate transactions conserve funds and do not double-count GDP.
  const latestEntry = sortedCycles.at(-1);
  const latest = latestEntry?.[1].summary ?? {};
  const sectorInterSales = sectors.reduce(
    (total, sector) => total + Number(sector.intermediateSalesLastTurnLocal ?? 0),
    0
  );
  const sectorInterConsumption = sectors.reduce(
    (total, sector) => total + Number(sector.intermediateConsumptionLastTurnLocal ?? 0),
    0
  );
  const sectorFinalSales = sectors.reduce(
    (total, sector) => total + Number(sector.finalSalesLastTurnLocal ?? 0),
    0
  );
  const sectorGrossOutput = sectors.reduce(
    (total, sector) => total + Number(sector.grossOutputLastTurnLocal ?? 0),
    0
  );
  const sectorGva = sectors.reduce(
    (total, sector) => total + Number(sector.grossValueAddedLastTurnLocal ?? 0),
    0
  );
  const sectorRevenue = sectors.reduce(
    (total, sector) => total + Number(sector.revenueLastTurnLocal ?? 0),
    0
  );
  const summaryInterCons = Number(latest.intermediateConsumptionLocal ?? 0);
  const summaryInterSales = Number(latest.intermediateSalesLocal ?? 0);
  const summaryGrossOutput = Number(latest.grossOutputLocal ?? 0);
  const summaryGva = Number(latest.grossValueAddedLocal ?? 0);
  const summaryFinalSales = summaryGva;
  const intermediateConserves =
    Math.abs(sectorInterSales - sectorInterConsumption) <=
      Math.max(0.05, sectorInterConsumption * 1e-9) &&
    Math.abs(summaryInterSales - summaryInterCons) <= Math.max(0.05, summaryInterCons * 1e-9) &&
    Math.abs(summaryInterCons - sectorInterConsumption) <=
      Math.max(0.05, sectorInterConsumption * 1e-9);
  const outputIdentity =
    Math.abs(sectorGrossOutput - (sectorInterSales + sectorFinalSales)) <=
      Math.max(0.05, sectorGrossOutput * 1e-9) &&
    Math.abs(summaryGrossOutput - (summaryInterSales + sectorFinalSales)) <=
      Math.max(0.05, summaryGrossOutput * 1e-9) &&
    Math.abs(summaryGva - summaryFinalSales) <= Math.max(0.05, summaryGva * 1e-9) &&
    Math.abs(sectorFinalSales - summaryFinalSales) <= Math.max(0.05, summaryGva * 1e-9) &&
    Math.abs(summaryGva - (summaryGrossOutput - summaryInterCons)) <=
      Math.max(0.05, summaryGva * 1e-9) &&
    Math.abs(sectorGva - summaryGva) <= Math.max(0.05, summaryGva * 1e-9) &&
    Math.abs(sectorGrossOutput - summaryGrossOutput) <= Math.max(0.05, summaryGrossOutput * 1e-9);
  const noDoubleCount =
    Math.abs(sectorRevenue - sectorFinalSales) <= Math.max(0.05, sectorFinalSales * 1e-9) &&
    Math.abs(
      Number(latest.investmentFundedLocal ?? 0) - Number(latest.investmentSalesLocal ?? 0)
    ) <= Math.max(0.05, Number(latest.investmentFundedLocal ?? 0) * 1e-9);
  checks.push({
    name: "intermediate-transactions-conserve-and-gva-not-double-counted",
    ok: intermediateConserves && outputIdentity && noDoubleCount,
    detail: {
      turn: latestEntry?.[0] ?? null,
      intermediateSalesLocal: round(sectorInterSales),
      intermediateConsumptionLocal: round(sectorInterConsumption),
      intermediateConserves,
      finalSalesLocal: round(sectorFinalSales),
      grossOutputLocal: round(sectorGrossOutput),
      grossValueAddedLocal: round(sectorGva),
      sectorRevenueLocal: round(sectorRevenue),
      summary: {
        intermediateSalesLocal: round(summaryInterSales),
        intermediateConsumptionLocal: round(summaryInterCons),
        finalSalesLocal: round(summaryFinalSales),
        grossOutputLocal: round(summaryGrossOutput),
        grossValueAddedLocal: round(summaryGva),
        investmentFundedLocal: round(Number(latest.investmentFundedLocal ?? 0)),
        investmentSalesLocal: round(Number(latest.investmentSalesLocal ?? 0)),
      },
      outputIdentity,
      revenueEqualsFinalSalesNotGrossOutput: noDoubleCount,
    },
  });

  // 8. Native NPC sector-manager persisted actions and outcomes.
  const managerSectors = sectors.map((sector) => ({
    sectorType: String(sector.sectorType),
    employees: Number(sector.employees ?? 0),
    openingEmployees: Number(sector.openingEmployees ?? 0),
    employeesVsOpening: sector.openingEmployees
      ? round(Number(sector.employees ?? 0) / Number(sector.openingEmployees) - 1, 4)
      : null,
    pricingPosture: sector.pricingPosture ?? null,
    lastPriceActionTurn: sector.lastPriceActionTurn ?? null,
    lastStaffingAction: sector.lastStaffingAction ?? null,
    lastStaffingActionTurn: sector.lastStaffingActionTurn ?? null,
    capacityUtilizationLastTurn: sector.capacityUtilizationLastTurn ?? null,
    investmentLastTurnLocal: round(Number(sector.investmentLastTurnLocal ?? 0)),
    revenueLastTurnLocal: round(Number(sector.revenueLastTurnLocal ?? 0)),
    wageArrearsLocal: round(Number(sector.wageArrearsLocal ?? 0)),
    loanStatus: String(sector.loanStatus ?? "unknown"),
    realCapacityAdditions: (sector.realCapacityAdditions ?? []).length,
  }));
  const managerActionTurns = managerSectors
    .flatMap((row) => [row.lastPriceActionTurn, row.lastStaffingActionTurn])
    .filter((value): value is number => typeof value === "number");
  const managerOutcomesOk =
    managerSectors.length > 0 &&
    managerSectors.some((row) => row.pricingPosture !== null) &&
    managerSectors.some((row) => row.lastStaffingAction !== null) &&
    managerActionTurns.length > 0;
  checks.push({
    name: "npc-sector-manager-persisted-actions-and-outcomes",
    ok: managerOutcomesOk,
    detail: {
      sectorManagers: managerSectors.length,
      latestActionTurn: managerActionTurns.length ? Math.max(...managerActionTurns) : null,
      staffingActionCounts: managerSectors.reduce<Record<string, number>>((counts, row) => {
        const key = String(row.lastStaffingAction ?? "none");
        counts[key] = (counts[key] ?? 0) + 1;
        return counts;
      }, {}),
      pricePostureRange: managerSectors.length
        ? [
            Math.min(...managerSectors.map((row) => Number(row.pricingPosture ?? 0))),
            Math.max(...managerSectors.map((row) => Number(row.pricingPosture ?? 0))),
          ]
        : null,
      sectors: managerSectors,
    },
  });

  // 9. Native NPC corporation manager decisions and their persisted sector settings.
  const nativeNpcCorps = await db
    .collection<Document>("corporations")
    .find(
      { countryId: "TER", "nppLastDecision.turn": { $exists: true } },
      {
        projection: {
          name: 1,
          tickerSymbol: 1,
          liquidCapital: 1,
          nppLastDecision: 1,
          corporateWorkout: 1,
        },
      }
    )
    .toArray();
  const nativeNpcIds = nativeNpcCorps.map((corp) => corp._id);
  const nativeNpcSectors = nativeNpcIds.length
    ? await db
        .collection<Document>("corporateSectors")
        .find(
          { corporationId: { $in: nativeNpcIds } },
          {
            projection: {
              corporationId: 1,
              stateId: 1,
              sectorType: 1,
              workers: 1,
              productionPolicy: 1,
              wageLevel: 1,
              pricingPosture: 1,
              revenue: 1,
              capitalStock: 1,
            },
          }
        )
        .toArray()
    : [];
  const nativeNpcDiagnostics = await db
    .collection<Document>("nppOperatorDiagnostics")
    .find({ turn: { $lte: Number(state?.currentTurn ?? 0) } })
    .sort({ turn: -1 })
    .limit(1)
    .toArray();
  const nativeNpcDecisionCounts: Record<string, number> = {};
  for (const corp of nativeNpcCorps) {
    const summary = String((corp.nppLastDecision as Document | undefined)?.summary ?? "none");
    nativeNpcDecisionCounts[summary] = (nativeNpcDecisionCounts[summary] ?? 0) + 1;
  }
  const nativeNpcDecisionTurns = nativeNpcCorps
    .map((corp) => Number((corp.nppLastDecision as Document | undefined)?.turn ?? 0))
    .filter((turn) => turn > 0);
  const numericSetting = (value: unknown) => typeof value === "number" && Number.isFinite(value);
  const nativeNpcSectorSettingsOk =
    nativeNpcSectors.length > 0 &&
    nativeNpcSectors.every(
      (sector) =>
        numericSetting(sector.productionPolicy) &&
        numericSetting(sector.wageLevel) &&
        numericSetting(sector.pricingPosture)
    );
  const latestDiagnostic = nativeNpcDiagnostics[0];
  const diagnosticsObserved = Number(latestDiagnostic?.corporationsObserved ?? 0);
  const nativeNpcDiagnosticsOk = !latestDiagnostic || diagnosticsObserved >= nativeNpcCorps.length;
  const nativeNpcOk =
    nativeNpcCorps.length === 0 ||
    (nativeNpcCorps.length >= 5 &&
      nativeNpcSectorSettingsOk &&
      nativeNpcCorps.every(
        (corp) => typeof (corp.nppLastDecision as Document | undefined)?.summary === "string"
      ) &&
      nativeNpcDiagnosticsOk);
  const settingRange = (select: (sector: Document) => number) =>
    nativeNpcSectors.length
      ? [Math.min(...nativeNpcSectors.map(select)), Math.max(...nativeNpcSectors.map(select))]
      : null;
  checks.push({
    name: "native-npc-corporation-decisions-and-settings",
    ok: nativeNpcOk,
    detail: {
      corporationsObserved: nativeNpcCorps.length,
      decisionCounts: nativeNpcDecisionCounts,
      latestDecisionTurn: nativeNpcDecisionTurns.length
        ? Math.max(...nativeNpcDecisionTurns)
        : null,
      sectorCount: nativeNpcSectors.length,
      sectorSettingsOk: nativeNpcSectorSettingsOk,
      productionPolicyRange: settingRange((sector) => Number(sector.productionPolicy)),
      wageLevelRange: settingRange((sector) => Number(sector.wageLevel)),
      pricingPostureRange: settingRange((sector) => Number(sector.pricingPosture)),
      diagnostics: latestDiagnostic
        ? {
            turn: Number(latestDiagnostic.turn ?? 0),
            corporationsObserved: diagnosticsObserved,
            budgetBandCounts: latestDiagnostic.budgetBandCounts ?? {},
            bindingGateCounts: latestDiagnostic.bindingGateCounts ?? {},
          }
        : null,
      nativeNpcDiagnosticsOk,
      corporations: nativeNpcCorps.map((corp) => ({
        name: String(corp.name ?? ""),
        tickerSymbol: corp.tickerSymbol ?? null,
        liquidCapitalLocal: round(Number(corp.liquidCapital ?? 0)),
        decision: corp.nppLastDecision ?? null,
        sectorWorkoutRecords: nativeNpcSectors.filter(
          (sector) => String(sector.corporationId) === String(corp._id)
        ).length,
        corporateWorkoutStage: (corp.corporateWorkout as Document | undefined)?.stage ?? null,
      })),
    },
  });

  return {
    database: dbName,
    turn: Number(state?.currentTurn ?? 0),
    checks,
    ok: checks.every((check) => check.ok),
  };
}

const client = new MongoClient(mongoBase);
await client.connect();
const results = [];
try {
  for (const name of databases) results.push(await inspectDatabase(client, name));
} finally {
  await client.close();
}
const report = {
  generatedAt: new Date().toISOString(),
  readOnly: true,
  databases: results,
  ok: results.every((result) => result.ok),
};
if (args.report) {
  const target = path.resolve(String(args.report));
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`);
}
console.log(
  JSON.stringify(
    {
      ok: report.ok,
      report: args.report ?? null,
      databases: results.map((result) => ({
        database: result.database,
        turn: result.turn,
        ok: result.ok,
        failed: result.checks.filter((check) => !check.ok).map((check) => check.name),
      })),
    },
    null,
    2
  )
);
if (!report.ok) process.exitCode = 1;
