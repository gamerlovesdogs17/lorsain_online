import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import type { BankingTransition } from "@/lib/banking/rules/boundary";
import type { FinancialTxType } from "@/lib/db/types/financialTxLog";
import { producerMoveLedgerLegs } from "@/lib/market/producerMarket/liveFundingRules";
import { isAnchorBalanced } from "@/lib/ledger/epsilon";

/** Ledger publication shares the native cash settlement's replay key and transaction. */
export function withTerenaFiscalLedger(
  transition: BankingTransition,
  txType: FinancialTxType
): BankingTransition {
  const legs = producerMoveLedgerLegs(transition);
  if (!legs || !isAnchorBalanced(legs)) throw new Error("Fiscal ledger legs are not balanced");
  const entry = {
    _id: new ObjectId(
      createHash("sha256").update(`${transition.key}:ledger`).digest("hex").slice(0, 24)
    ),
    txType,
    turn: transition.turn,
    createdAt: new Date(),
    emitSite: "terena/fundedFiscalCash",
    balanced: true,
    legs,
  };
  return {
    ...transition,
    projections: [
      ...transition.projections,
      {
        collection: "ledgerEntries",
        insert: entry,
        note: "Publish actual fiscal cash counterparties",
      },
    ],
  };
}
