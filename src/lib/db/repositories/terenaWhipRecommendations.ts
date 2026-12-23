import type { Collection, Document } from "mongodb";
import type { TerenaWhipRecommendation } from "@/lib/countries/ter/legislature/leadership/types";
import type { CollectionSource } from "./source";

/** Typed handle on the `terenaWhipRecommendations` collection. */
export function terenaWhipRecommendationsCollection<
  TSchema extends Document = TerenaWhipRecommendation,
>(db: CollectionSource): Collection<TSchema> {
  return db.collection<TSchema>("terenaWhipRecommendations");
}
