import { MongoServerError, type Db, type Document } from "mongodb";

/**
 * Raw collection helpers for maintenance flows that must cover every
 * collection in the database, such as the pre-reset backup and the native
 * reset clear. Normal reads and writes use the named repository getters.
 */
export function rawWorldCollection(db: Db, name: string) {
  return db.collection<Document>(name);
}

/** User collection names, excluding Mongo system collections. */
export async function listWorldCollectionNames(db: Db): Promise<string[]> {
  const listed = await db.listCollections({}, { nameOnly: true }).toArray();
  return listed
    .map((entry) => entry.name)
    .filter((name) => !name.startsWith("system."))
    .sort();
}

export async function dropWorldCollectionIfPresent(db: Db, name: string): Promise<void> {
  try {
    await rawWorldCollection(db, name).drop();
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 26) return;
    throw error;
  }
}
