import type { Collection, Document } from "mongodb";
import type { TerenaLeadershipElection } from "@/lib/countries/ter/legislature/leadership/types";
import type { CollectionSource } from "./source";

/** Typed handle on the `terenaAssemblyLeadershipElections` collection. */
export function terenaAssemblyLeadershipElectionsCollection<
  TSchema extends Document = TerenaLeadershipElection,
>(db: CollectionSource): Collection<TSchema> {
  return db.collection<TSchema>("terenaAssemblyLeadershipElections");
}
