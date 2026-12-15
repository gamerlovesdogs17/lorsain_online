import type { Db } from "mongodb";
import { withTerenaOpeningAdmission } from "./openingAdmission";
import { withSessionDb } from "@/lib/db/sessionDb";
import { writeBalanceSnapshot } from "@/lib/ledger/balanceSnapshot";
import { balanceSnapshotsCollection } from "@/lib/db/repositories/balanceSnapshots";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { gameConfigCollection } from "@/lib/db/repositories/gameConfig";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { exchangeRatesCollection } from "@/lib/db/repositories/exchangeRates";
import { bondMarketPoolsCollection } from "@/lib/db/repositories/bondMarketPools";
import { sovereignCouponBook } from "@/lib/budget/rules/sovereignDebtService";
import { assertTerenaOpeningWorld } from "./seedEconomy";
import monetary from "./data/terena_monetary_opening_2028.json";

/** Establish an opening deposit backed by recognized debt; never record it as current revenue or issuance. */
export async function seedTerenaTreasury(db: Db) {
  await assertTerenaOpeningWorld(db);
  return withTerenaOpeningAdmission(db, () =>
    withSessionDb(db, async (tx) => {
      await assertTerenaOpeningWorld(tx);
      const world = await gameStateCollection(tx).findOne(
        { _id: "current" },
        { projection: { currentTurn: 1 } }
      );
      const config = await gameConfigCollection(tx).findOne({ _id: "default" });
      if (
        world?.currentTurn !== 0 ||
        config?.treasuryCashLedgerEnabled !== true ||
        config.ledgerShadow !== true
      )
        throw new Error(
          "Opening treasury requires turn zero and native funded-cash/ledger configuration"
        );
      const quote = await exchangeRatesCollection(tx).findOne({ currencyCode: "TRN" });
      if (quote?.rate !== 2) throw new Error("Opening treasury requires the calibrated quotation");
      const witness = await balanceSnapshotsCollection(tx).findOne({ turn: 0 });
      const anchorCash = monetary.government.openingCashTrn / quote.rate;
      if (witness) {
        if (witness.balances["government_cash:TER:TRN"] !== anchorCash)
          throw new Error("Existing opening balance witness belongs to a different treasury state");
        return { funded: false, preserved: true };
      }
      if (await balanceSnapshotsCollection(tx).countDocuments())
        throw new Error("An observed economic world cannot receive opening funding");
      const budget = await federalBudgetCollection(tx).findOne({ _id: "TER" });
      const bonds = await bondsCollection(tx)
        .find({ countryId: "TER", issuerType: "sovereign" })
        .toArray();
      const book = sovereignCouponBook(bonds);
      const centralBankFace = bonds.reduce(
        (sum, row) => sum + (row.centralBankHoldings ?? 0) * row.faceValue,
        0
      );
      if (
        book.face !== monetary.government.debtPrincipalTrn ||
        book.annualCoupon !== 84_240_000_000 ||
        centralBankFace !== monetary.centralBank.sovereignAssetsTrn ||
        !(await bondMarketPoolsCollection(tx).findOne({ _id: "TRN" })) ||
        budget?.countryId !== "TER" ||
        budget.currencyCode !== "TRN" ||
        budget.treasuryCashLocal !== 0 ||
        budget.debt.principal !== book.face ||
        budget.spending.debtInterest !== book.annualCoupon
      )
        throw new Error("Opening treasury lacks its reconciled sovereign counterparties");
      const result = await federalBudgetCollection(tx).updateOne(
        { _id: "TER", treasuryCashLocal: 0, "debt.principal": book.face },
        { $set: { treasuryCashLocal: monetary.government.openingCashTrn } }
      );
      if (result.matchedCount !== 1)
        throw new Error("Treasury opening balance changed concurrently");
      await writeBalanceSnapshot(tx, 0, { treasuryCashLedgerEnabled: true });
      const saved = await balanceSnapshotsCollection(tx).findOne({ turn: 0 });
      if (saved?.balances["government_cash:TER:TRN"] !== anchorCash)
        throw new Error("Native opening balance witness was not persisted");
      return { funded: true, preserved: false };
    })
  );
}
