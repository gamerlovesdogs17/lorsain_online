import type { Db } from "mongodb";
import { withTerenaOpeningAdmission } from "./openingAdmission";
import { withSessionDb } from "@/lib/db/sessionDb";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { bondMarketPoolsCollection } from "@/lib/db/repositories/bondMarketPools";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { centralBanksCollection } from "@/lib/db/repositories/centralBanks";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { assertTerenaOpeningWorld } from "./seedEconomy";
import { terenaOpeningId } from "./openingIds";
import { terenaSovereignOpening } from "./rules/sovereignOpening";
import monetary from "./data/terena_monetary_opening_2028.json";

/** Instrument existing debt without raising principal, cash or borrowing proceeds. */
export async function seedTerenaSovereign(db: Db, now: Date) {
  await assertTerenaOpeningWorld(db);
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid sovereign opening timestamp");
  return withTerenaOpeningAdmission(db, () =>
    withSessionDb(db, async (tx) => {
      await assertTerenaOpeningWorld(tx);
      const world = await gameStateCollection(tx).findOne(
        { _id: "current" },
        { projection: { currentTurn: 1 } }
      );
      const plan = terenaSovereignOpening(monetary, world!.currentTurn);
      const docs = plan.map(({ key, ...row }) => ({
        ...row,
        _id: terenaOpeningId("sovereign", key),
        corporationId: terenaOpeningId("sovereign-issuer", "TER"),
        createdAt: now,
        updatedAt: now,
      }));
      const existing = await bondsCollection(tx)
        .find({ $or: [{ countryId: "TER" }, { _id: { $in: docs.map((row) => row._id) } }] })
        .toArray();
      const ids = new Set(docs.map((row) => row._id.toHexString()));
      if (
        existing.some(
          (row) =>
            row.countryId !== "TER" ||
            !ids.has(row._id.toHexString()) ||
            row.currencyCode !== "TRN" ||
            row.issuerType !== "sovereign"
        )
      )
        throw new Error("Conflicting sovereign opening identities");
      if (existing.length) {
        if (
          existing.length !== docs.length ||
          !(await bondMarketPoolsCollection(tx).findOne({ _id: "TRN" }))
        )
          throw new Error("Partial sovereign opening requires explicit recovery");
        return { inserted: 0, preserved: existing.length };
      }
      const budget = await federalBudgetCollection(tx).findOne({ _id: "TER" });
      const bank = await centralBanksCollection(tx).findOne({ _id: "TER" });
      if (
        budget?.countryId !== "TER" ||
        budget.currencyCode !== "TRN" ||
        budget.debt.principal !== monetary.government.debtPrincipalTrn ||
        budget.spending.debtInterest !== 84_240_000_000 ||
        bank?.countryId !== "TER"
      )
        throw new Error(
          "Calibrated native fiscal and central-bank records must precede sovereign claims"
        );
      if (await bondMarketPoolsCollection(tx).findOne({ _id: "TRN" }))
        throw new Error("An existing institutional pool cannot be replaced by opening state");
      await bondMarketPoolsCollection(tx).insertOne({
        _id: "TRN",
        cashLocal: 0,
        targetCashLocal: 0,
        lifetime: {},
        appetiteByCountry: { TER: 1 },
        createdAt: now,
        updatedAt: now,
      });
      await bondsCollection(tx).insertMany(docs);
      return { inserted: docs.length, preserved: 0 };
    })
  );
}
