import type { Collection, Document } from "mongodb";
import type { CollectionSource } from "./source";
import {
  BACKGROUND_BUSINESS_SECTORS,
  BACKGROUND_ECONOMY_BOOKS,
  type TerenaBackgroundBookDoc,
  type TerenaBackgroundSectorDoc,
} from "../types/backgroundEconomy";

export function backgroundEconomyBooksCollection<
  TSchema extends Document = TerenaBackgroundBookDoc,
>(db: CollectionSource): Collection<TSchema> {
  return db.collection<TSchema>(BACKGROUND_ECONOMY_BOOKS);
}

export function backgroundBusinessSectorsCollection<
  TSchema extends Document = TerenaBackgroundSectorDoc,
>(db: CollectionSource): Collection<TSchema> {
  return db.collection<TSchema>(BACKGROUND_BUSINESS_SECTORS);
}
