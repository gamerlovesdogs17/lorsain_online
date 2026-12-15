import type { Db } from "mongodb";
import { withTerenaOpeningAdmission } from "./openingAdmission";
import { withSessionDb } from "@/lib/db/sessionDb";
import { centralBanksCollection } from "@/lib/db/repositories/centralBanks";
import { moneySupplySnapshotsCollection } from "@/lib/db/repositories/moneySupplySnapshots";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { gameConfigCollection } from "@/lib/db/repositories/gameConfig";
import { snapshotMoneySupply } from "@/lib/moneySupply/snapshot";
import { sovereignCouponBook } from "@/lib/budget/rules/sovereignDebtService";
import { assertTerenaOpeningWorld } from "./seedEconomy";
import monetary from "./data/terena_monetary_opening_2028.json";

/** Native unmodeled-economy cash/deposit pool, not a licensed bank's loan or deposit ledger. */
export async function seedTerenaMonetaryStocks(db: Db) {
  await assertTerenaOpeningWorld(db);
  return withTerenaOpeningAdmission(db, () =>
    withSessionDb(db, async (tx) => {
      await assertTerenaOpeningWorld(tx);
      const world = await gameStateCollection(tx).findOne({ _id: "current" });
      const config = await gameConfigCollection(tx).findOne({ _id: "default" });
      if (
        world?.currentTurn !== 0 ||
        config?.moneySupplyEnabled !== true ||
        config.treasuryCashLedgerEnabled !== true ||
        config.ledgerShadow !== true
      )
        throw new Error(
          "Opening broad money requires turn-zero native monetary and funded-cash accounting"
        );
      const witness = await moneySupplySnapshotsCollection(tx).findOne({ _id: "0:TRN" });
      const amount = monetary.nativeProjection.externalBroadMoneyTrn;
      if (witness) {
        if (witness.countryId !== "TER" || witness.externalBroadMoney !== amount)
          throw new Error("Existing monetary opening belongs to a different calibration");
        return { inserted: false, preserved: true };
      }
      if (await moneySupplySnapshotsCollection(tx).countDocuments())
        throw new Error("Observed monetary worlds cannot receive an opening stock");
      const bank = await centralBanksCollection(tx).findOne({ _id: "TER" });
      const budget = await federalBudgetCollection(tx).findOne({ _id: "TER" });
      const book = sovereignCouponBook(
        await bondsCollection(tx)
          .find({
            countryId: "TER",
            issuerType: "sovereign",
          })
          .toArray()
      );
      if (
        bank?.countryId !== "TER" ||
        bank.externalBroadMoney != null ||
        budget?.treasuryCashLocal !== monetary.government.openingCashTrn ||
        book.face !== monetary.government.debtPrincipalTrn
      )
        throw new Error("Opening monetary stock lacks untouched native financial dependencies");
      const changed = await centralBanksCollection(tx).updateOne(
        { _id: "TER", externalBroadMoney: { $exists: false } },
        { $set: { externalBroadMoney: amount, netMoneyCreatedLifetime: 0, monetaryOperations: [] } }
      );
      if (changed.matchedCount !== 1) throw new Error("Monetary stock changed concurrently");
      await snapshotMoneySupply(tx, 0);
      const saved = await moneySupplySnapshotsCollection(tx).findOne({ _id: "0:TRN" });
      if (saved?.externalBroadMoney !== amount || saved.countryId !== "TER")
        throw new Error("Native opening monetary observation was not persisted");
      return { inserted: true, preserved: false };
    })
  );
}
