import type { Collection, Document } from "mongodb";
import type { TerenaCensureMotion } from "../types/terenaCensure";
import type { CollectionSource } from "./source";

/**
 * Typed handle on the `terenaCensureMotions` collection. Every read and write
 * of this collection goes through a handle from here.
 */
export function terenaCensureMotionsCollection<TSchema extends Document = TerenaCensureMotion>(
  db: CollectionSource
): Collection<TSchema> {
  return db.collection<TSchema>("terenaCensureMotions");
}
