import type { Collection, Document } from "mongodb";
import type { TerenaFloorLeaderPriority } from "@/lib/countries/ter/legislature/leadership/types";
import type { CollectionSource } from "./source";

/** Typed handle on the `terenaFloorLeaderPriorities` collection. */
export function terenaFloorLeaderPrioritiesCollection<
  TSchema extends Document = TerenaFloorLeaderPriority,
>(db: CollectionSource): Collection<TSchema> {
  return db.collection<TSchema>("terenaFloorLeaderPriorities");
}
