/**
 * Bounded pruning of the two money journals that otherwise grow forever:
 * `ledgerEntries` (double-entry shadow ledger) and `bankMoneyMoves` (atomic
 * money-move records). Neither is covered by a TTL index or by
 * {@link RETENTION_POLICIES}, and together they add several MB per turn.
 *
 * Why plain deletes (no R2 archive): `ledgerEntries` is a shadow ledger. No
 * balance is derived from it; every reader is current-turn reconciliation, a
 * 48-turn turnover window, or an idempotent upsert that would rebuild an
 * identical row. `financialTxLog`, the forensic trail it mirrors, already
 * expires at the same 720-turn window.
 *
 * `bankMoneyMoves` doubles as the idempotency record for settlements, so only
 * terminal, fully projected moves of high-volume kinds whose keys embed the
 * turn or a one-off operation id are pruned. Kinds that carry live state on an
 * applied record (political media orders), act as one-off completion proofs
 * (savings migration), or are looked up by claim id without a turn bound
 * (sovereign payouts, guarantee claims, arrears) are never touched.
 */
import type { Db, Document } from "mongodb";
import { TX_TTL_TURNS } from "@/lib/db/types/financialTxLog";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { gameStateCollection } from "@/lib/db/repositories/gameState";

/** Turns of money-move history kept live, matching `financialTxLog`. */
export const MONEY_JOURNAL_RETENTION_TURNS = TX_TTL_TURNS;

/**
 * `ledgerEntries` is a shadow ledger with current-turn reconciliation and a
 * 48-turn turnover reader, so it does not need the forensic log's full window.
 */
export const LEDGER_ENTRY_RETENTION_TURNS = 168;

/**
 * Terminal, fully projected moves whose receipts stay as idempotency stubs.
 * Their arrays are replay input only while a transition can still be retried;
 * after {@link COMPACT_SAFE_TURNS} turns only the outcome fields are needed.
 */
const COMPACTED_MONEY_MOVE_KINDS: readonly string[] = Object.freeze([
  "terena_background_cycle",
  "terena_market_advance",
  "terena_market_return",
  "producer-economy",
  "sovereign_coupon_funded_batch_payout",
  "treasury_corporation_payment",
  "fund_float_sell",
  "producer_household_bank_deposit",
  "producer_household_spending_power_transfer",
  "terena_recurring_primary",
  "terena_background_tax",
]);
const COMPACT_SAFE_TURNS = 24;
const MONEY_MOVE_COMPACT_BATCH = 25;

/** Money-move kinds safe to prune once terminal and older than the window. */
const PRUNABLE_MONEY_MOVE_KINDS: readonly string[] = Object.freeze([
  "manufacturing.product.advertising",
  "manufacturing.product.advertising.clearing",
  "corporate_operating_gross_receipt",
  "corporate_operating_loss",
  "corporate_operating_loss_batch",
  "corporate_operating_net_batch",
  "corporate_operating_net_receipt",
  "corporate_tax_withholding",
  "npc_loan_service",
  "npc_book_settlement",
  "npc_deposit_flow",
  "loan_service",
  "insurance_premium",
  "organization_dues",
  "fund_float_buy",
  "fund_float_sell",
  "fund_queued_redemption",
  "fund_queued_redemption_batch",
]);

/**
 * Rows deleted per collection per run. A single deleteMany over a couple of
 * turns of ledgerEntries (~60k rows a turn) held the write path for ~20s, so
 * each run now deletes one small batch and the cron runs every minute: the
 * minute between runs is the pause. 5,000 ledger rows a minute drains a large
 * backlog in a day or two; money moves are ~23 KB each, so their batch is
 * smaller.
 */
const LEDGER_PRUNE_BATCH = 5_000;
const MONEY_MOVE_PRUNE_BATCH = 500;

export interface MoneyJournalPruneOptions {
  ledgerBatch?: number;
  moneyMoveBatch?: number;
  compactBatch?: number;
}

export interface MoneyJournalPruneResult {
  skipped?: "turn-processing" | "no-game-state";
  cutoff: number;
  ledgerCutoff: number;
  ledgerEntries: number;
  bankMoneyMoves: number;
  compactedMoneyMoves: number;
}

function ledgerEntriesPruneFilter(cutoff: number): Document {
  return { turn: { $lt: cutoff } };
}

function bankMoneyMovesPruneFilter(cutoff: number): Document {
  return {
    turn: { $lt: cutoff },
    $and: [
      {
        $or: [
          { kind: { $in: [...PRUNABLE_MONEY_MOVE_KINDS] } },
          {
            kind: "turn-value-settlement",
            phase: {
              $in: [
                "supply-agreement-cash",
                "supply-agreement-plan-chunk",
                "supply-agreement-projection",
              ],
            },
            supplyProjectionsComplete: true,
          },
        ],
      },
    ],
    status: { $in: ["applied", "rejected"] },
    treasuryReserveRecoveryPending: { $ne: true },
    // Keep legacy records whose projections never completed: recovery
    // (`unfinishedSettlementFilter`) still resumes them.
    $or: [{ "projections.0": { $exists: false } }, { projectionsCompletedAt: { $exists: true } }],
  };
}

type GameStateLock = { _id: string; currentTurn?: number; isProcessing?: boolean };

/**
 * Deletes one batch of the oldest prunable rows. Ids are read with an _id-only
 * projection, and the delete re-applies the filter so a row that changed since
 * the read is kept.
 */
async function deleteOldestBatch(
  db: Db,
  collection: "ledgerEntries" | "bankMoneyMoves",
  filter: Document,
  batch: number
): Promise<number> {
  const col = db.collection<Document>(collection);
  const rows = await col
    .find(filter, { projection: { _id: 1 } })
    .sort({ turn: 1 })
    .limit(batch)
    .toArray();
  if (rows.length === 0) return 0;
  const result = await col.deleteMany({ ...filter, _id: { $in: rows.map((row) => row._id) } });
  return result.deletedCount ?? 0;
}

/**
 * Replace the replay input of settled high-volume moves with a small receipt
 * stub once the transition can no longer be retried within its turn.
 */
async function compactSettledMoneyMoves(
  db: Db,
  currentTurn: number,
  batch: number
): Promise<number> {
  const filter: Document = {
    kind: { $in: [...COMPACTED_MONEY_MOVE_KINDS] },
    status: "applied",
    turn: { $lt: currentTurn - COMPACT_SAFE_TURNS },
    projectionsCompletedAt: { $exists: true },
    treasuryReserveRecoveryPending: { $ne: true },
    $or: [{ "projections.0": { $exists: true } }, { "legs.0": { $exists: true } }],
  };
  const col = bankMoneyMovesCollection(db);
  const rows = await col
    .find(filter, { projection: { _id: 1 } })
    .sort({ turn: 1 })
    .limit(batch)
    .toArray();
  if (rows.length === 0) return 0;
  const result = await col.updateMany(
    { ...filter, _id: { $in: rows.map((row) => row._id) } },
    {
      $unset: { projections: "", legs: "" },
      $set: { receiptCompactedAt: new Date(), receiptCompacted: true },
    }
  );
  return result.modifiedCount ?? 0;
}

/**
 * Delete one batch of money-move and shadow-ledger rows older than their
 * windows and compact one batch of settled move receipts. Skips while a turn
 * holds the processing lock so it never competes with the turn for the
 * database. Runs every minute; each run is one short batch per collection.
 */
export async function pruneMoneyJournals(
  db: Db,
  opts: MoneyJournalPruneOptions = {}
): Promise<MoneyJournalPruneResult> {
  const state = await gameStateCollection<GameStateLock>(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1, isProcessing: 1 } }
  );
  const currentTurn = state?.currentTurn;
  if (typeof currentTurn !== "number" || !Number.isFinite(currentTurn)) {
    return {
      skipped: "no-game-state",
      cutoff: 0,
      ledgerCutoff: 0,
      ledgerEntries: 0,
      bankMoneyMoves: 0,
      compactedMoneyMoves: 0,
    };
  }
  const cutoff = currentTurn - MONEY_JOURNAL_RETENTION_TURNS;
  const ledgerCutoff = currentTurn - LEDGER_ENTRY_RETENTION_TURNS;
  if (state?.isProcessing) {
    return {
      skipped: "turn-processing",
      cutoff,
      ledgerCutoff,
      ledgerEntries: 0,
      bankMoneyMoves: 0,
      compactedMoneyMoves: 0,
    };
  }

  const bankMoneyMoves =
    cutoff > 0
      ? await deleteOldestBatch(
          db,
          "bankMoneyMoves",
          bankMoneyMovesPruneFilter(cutoff),
          opts.moneyMoveBatch ?? MONEY_MOVE_PRUNE_BATCH
        )
      : 0;
  const ledgerEntries =
    ledgerCutoff > 0
      ? await deleteOldestBatch(
          db,
          "ledgerEntries",
          ledgerEntriesPruneFilter(ledgerCutoff),
          opts.ledgerBatch ?? LEDGER_PRUNE_BATCH
        )
      : 0;
  const compactedMoneyMoves = await compactSettledMoneyMoves(
    db,
    currentTurn,
    opts.compactBatch ?? MONEY_MOVE_COMPACT_BATCH
  );
  return { cutoff, ledgerCutoff, ledgerEntries, bankMoneyMoves, compactedMoneyMoves };
}
