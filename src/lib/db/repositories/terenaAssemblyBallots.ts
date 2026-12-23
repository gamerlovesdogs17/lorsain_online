import type { Collection, Document } from "mongodb";
import type { TerenaAssemblyBallot } from "../types/terenaAssemblyBallot";
import type { CollectionSource } from "./source";

/**
 * Typed handle on the `terenaAssemblyBallots` collection. Every read and write
 * of this collection goes through a handle from here; the data access ratchet
 * rejects a direct `.collection("terenaAssemblyBallots")` anywhere else. Pass
 * a document type only when a call site deliberately reads a narrower shape.
 */
export function terenaAssemblyBallotsCollection<TSchema extends Document = TerenaAssemblyBallot>(
  db: CollectionSource
): Collection<TSchema> {
  return db.collection<TSchema>("terenaAssemblyBallots");
}

export const TERENA_ASSEMBLY_BALLOT_INDEX = {
  collection: "terenaAssemblyBallots" as const,
  keys: { electionId: 1, characterId: 1 },
  options: { name: "unique_terena_assembly_ballot_per_voter", unique: true as const },
};
