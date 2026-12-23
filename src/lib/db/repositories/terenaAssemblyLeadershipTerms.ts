import type { Collection, Document } from "mongodb";
import type { TerenaLeadershipTerm } from "@/lib/countries/ter/legislature/leadership/types";
import type { CollectionSource } from "./source";

/** Typed handle on the `terenaAssemblyLeadershipTerms` collection. */
export function terenaAssemblyLeadershipTermsCollection<
  TSchema extends Document = TerenaLeadershipTerm,
>(db: CollectionSource): Collection<TSchema> {
  return db.collection<TSchema>("terenaAssemblyLeadershipTerms");
}
