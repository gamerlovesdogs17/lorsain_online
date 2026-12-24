import type { Db } from "mongodb";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { financialTxLogCollection } from "@/lib/db/repositories/financialTxLog";
import { indexFundTransactionsCollection } from "@/lib/db/repositories/indexFundTransactions";
import { ledgerEntriesCollection } from "@/lib/db/repositories/ledgerEntries";
import { createPlannedIndexes, type IndexPlan } from "../indexPlans";
import type { Migration } from "../types";

/** Indexes replaced by a query-covering compound or unused by any read path. */
export const STORAGE_INDEX_DROPS = [
  {
    collection: "financialTxLog",
    name: "financialTxLog_turn_desc",
    reason:
      "Prefix duplicate of financialTxLog_turn_createdAt_id ({turn:-1, createdAt:-1, _id:-1}).",
  },
  {
    collection: "ledgerEntries",
    name: "ledgerEntries_balanced",
    reason: "No reader filters on balanced; reconciliation computes balance from legs.",
  },
  {
    collection: "bankMoneyMoves",
    name: "bankMoneyMoves_turn_desc",
    reason:
      "Turn range and sort are covered by bankMoneyMoves_turn_kind_status or kind_status_turn.",
  },
] as const;

/** Canonical fund transaction history indexes. The established names match mature worlds. */
export const FUND_TRANSACTION_INDEX_PLANS: readonly IndexPlan[] = [
  {
    collection: "indexFundTransactions",
    keys: { fundId: 1, createdAt: -1 },
    options: { name: "idx_indexFundTransactions_fund_created", background: true },
  },
  {
    collection: "indexFundTransactions",
    keys: { characterId: 1, createdAt: -1 },
    options: {
      name: "idx_indexFundTransactions_character_created",
      sparse: true,
      background: true,
    },
  },
];

/** Alternate names created by an older seed definition for the same two indexes. */
export const SUPERSEDED_FUND_TRANSACTION_INDEXES = [
  "indexFundTransactions_fund_createdAt",
  "indexFundTransactions_character_createdAt",
] as const;

function isMissingIndex(error: unknown): boolean {
  const code = (error as { code?: unknown; codeName?: unknown }) ?? {};
  return (
    code.code === 27 ||
    code.codeName === "IndexNotFound" ||
    code.code === 26 ||
    code.codeName === "NamespaceNotFound"
  );
}

export type StorageIndexCollection =
  "financialTxLog" | "ledgerEntries" | "bankMoneyMoves" | "indexFundTransactions";

export async function dropIndexIfPresent(
  db: Db,
  collection: StorageIndexCollection,
  name: string
): Promise<boolean> {
  const col =
    collection === "financialTxLog"
      ? financialTxLogCollection(db)
      : collection === "ledgerEntries"
        ? ledgerEntriesCollection(db)
        : collection === "bankMoneyMoves"
          ? bankMoneyMovesCollection(db)
          : indexFundTransactionsCollection(db);
  try {
    await col.dropIndex(name);
    return true;
  } catch (error) {
    if (isMissingIndex(error)) return false;
    throw error;
  }
}

/**
 * Remove redundant log indexes and align fund transaction history index names
 * between fresh seeds and upgraded worlds. MongoDB rejects creating a second
 * index name for an existing key pattern, so older alternate names must be
 * dropped before the canonical names are ensured (a short index rebuild gap is
 * unavoidable; reads keep working without the index).
 */
export const migration: Migration = {
  id: "2026-12-24-storage-index-hygiene",
  description:
    "Drop redundant financial, ledger and money-move indexes and unify fund transaction index names.",
  idempotent: true,
  async execute(db, ctx) {
    const notes: string[] = [];
    let changed = ctx.dryRun ? 0 : FUND_TRANSACTION_INDEX_PLANS.length;

    for (const name of SUPERSEDED_FUND_TRANSACTION_INDEXES) {
      const label = `indexFundTransactions.${name}`;
      if (ctx.dryRun) {
        notes.push(`would drop superseded ${label} if present`);
        continue;
      }
      if (await dropIndexIfPresent(db, "indexFundTransactions", name)) {
        changed += 1;
        notes.push(`dropped superseded ${label}`);
      }
    }

    const ensure = await createPlannedIndexes(db, ctx.dryRun, FUND_TRANSACTION_INDEX_PLANS);
    notes.push(...(ensure.notes ?? []));

    for (const index of STORAGE_INDEX_DROPS) {
      const label = `${index.collection}.${index.name}`;
      if (ctx.dryRun) {
        notes.push(`would drop ${label} if present`);
        continue;
      }
      if (await dropIndexIfPresent(db, index.collection, index.name)) {
        changed += 1;
        notes.push(`dropped ${label}`);
      } else {
        notes.push(`${label} not present`);
      }
    }

    return {
      documentsScanned: STORAGE_INDEX_DROPS.length + FUND_TRANSACTION_INDEX_PLANS.length,
      documentsUpdated: changed,
      notes,
    };
  },
};
