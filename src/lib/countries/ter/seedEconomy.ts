/**
 * seedTerenaEconomy inserts native opening fiscal and monetary records once.
 * It requires an empty opening draft and never creates unsupported money stocks.
 */
import type { Db, Document } from "mongodb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { exchangeRatesCollection } from "@/lib/db/repositories/exchangeRates";
import { centralBanksCollection } from "@/lib/db/repositories/centralBanks";
import { prepareProvisionalTerenaEconomy } from "./provisionalEconomy";
import { terenaBudgetConfig } from "./budget";
import { assertOpeningTerenaDraft, assertTerenaFiscalReconciliation } from "./rules/seedPolicy";
import { buildTerenaMonetarySeed } from "./rules/monetarySeed";

type StringIdDocument = Document & { _id: string };

export async function assertTerenaOpeningWorld(db: Db): Promise<void> {
  const world = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { preset: 1, currentTurn: 1, isActive: 1, isProcessing: 1 } }
  );
  assertOpeningTerenaDraft(world, await charactersCollection(db).countDocuments());
}

export async function seedTerenaEconomy(db: Db, now: Date): Promise<void> {
  await assertTerenaOpeningWorld(db);
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid seed timestamp");
  const { buildNationalBudgetSeed } = await import("@/lib/seeds/reference/budgets");
  const draft = prepareProvisionalTerenaEconomy();
  const budget = buildNationalBudgetSeed(terenaBudgetConfig(now));
  assertTerenaFiscalReconciliation(budget, draft.annualFiscalInputs);
  const { rates, bank } = buildTerenaMonetarySeed(draft, now);
  for (const [collection, doc] of [
    [federalBudgetCollection<StringIdDocument>(db), { ...budget, updatedAt: now }],
    [exchangeRatesCollection<StringIdDocument>(db), rates],
    [centralBanksCollection<StringIdDocument>(db), bank],
  ] as const) {
    const existing = await collection.findOne({ _id: doc._id }, { projection: { countryId: 1 } });
    if (existing && existing.countryId !== "TER")
      throw new Error("Economic seed identity belongs to another country");
  }
  await federalBudgetCollection(db).updateOne(
    { _id: budget._id },
    { $setOnInsert: { ...budget, updatedAt: now } },
    { upsert: true }
  );
  await exchangeRatesCollection<StringIdDocument>(db).updateOne(
    { _id: "TER" },
    { $setOnInsert: rates },
    { upsert: true }
  );
  await centralBanksCollection<StringIdDocument>(db).updateOne(
    { _id: "TER" },
    { $setOnInsert: bank },
    { upsert: true }
  );
}
