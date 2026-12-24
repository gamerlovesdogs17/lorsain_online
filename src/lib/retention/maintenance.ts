import type { Db } from "mongodb";
import { pruneMoneyJournals, type MoneyJournalPruneOptions } from "./moneyJournalPrune";
import { pruneProducerReceipts, type ProducerReceiptPruneOptions } from "./producerReceiptPrune";

export interface RetentionDrainOptions {
  maxMoneyPasses?: number;
  maxReceiptPasses?: number;
  money?: MoneyJournalPruneOptions;
  receipts?: ProducerReceiptPruneOptions;
}

export interface RetentionDrainResult {
  moneyPasses: number;
  ledgerEntries: number;
  bankMoneyMoves: number;
  compactedMoneyMoves: number;
  receiptPasses: number;
  prunedTurns: number;
  deletedChunks: number;
  skipped?: "turn-processing" | "no-game-state";
  drained: boolean;
}

/**
 * Run the same bounded retention batches the production minute cron executes
 * until the backlog is gone. A maintenance or qualification caller uses this
 * when no cron scheduler is running, such as a headless horizon loop.
 */
export async function drainRetentionBacklog(
  db: Db,
  options: RetentionDrainOptions = {}
): Promise<RetentionDrainResult> {
  const maxMoneyPasses = options.maxMoneyPasses ?? 10_000;
  const maxReceiptPasses = options.maxReceiptPasses ?? 1_000;
  const result: RetentionDrainResult = {
    moneyPasses: 0,
    ledgerEntries: 0,
    bankMoneyMoves: 0,
    compactedMoneyMoves: 0,
    receiptPasses: 0,
    prunedTurns: 0,
    deletedChunks: 0,
    drained: true,
  };

  let moneyIdle = false;
  while (result.moneyPasses < maxMoneyPasses) {
    const pass = await pruneMoneyJournals(db, options.money);
    result.moneyPasses += 1;
    if (pass.skipped) {
      result.skipped = pass.skipped;
      return { ...result, drained: false };
    }
    result.ledgerEntries += pass.ledgerEntries;
    result.bankMoneyMoves += pass.bankMoneyMoves;
    result.compactedMoneyMoves += pass.compactedMoneyMoves;
    if (pass.ledgerEntries === 0 && pass.bankMoneyMoves === 0 && pass.compactedMoneyMoves === 0) {
      moneyIdle = true;
      break;
    }
  }

  let receiptsIdle = false;
  while (result.receiptPasses < maxReceiptPasses) {
    const pass = await pruneProducerReceipts(db, options.receipts);
    result.receiptPasses += 1;
    if (pass.skipped) {
      result.skipped = pass.skipped;
      return { ...result, drained: false };
    }
    result.prunedTurns += pass.prunedTurns;
    result.deletedChunks += pass.deletedChunks;
    if (pass.prunedTurns === 0 && pass.deletedChunks === 0) {
      receiptsIdle = true;
      break;
    }
  }

  return { ...result, drained: moneyIdle && receiptsIdle };
}
