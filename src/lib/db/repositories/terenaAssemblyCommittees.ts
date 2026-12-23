import type { Collection, Document } from "mongodb";
import type { CollectionSource } from "./source";

/** Typed handle on the `terenaAssemblyCommittees` collection. */
export function terenaAssemblyCommitteesCollection<TSchema extends Document = Document>(
  db: CollectionSource
): Collection<TSchema> {
  return db.collection<TSchema>("terenaAssemblyCommittees");
}
