import type { Db, Document, ObjectId } from "mongodb";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";

const COURT_JUSTICE_OFFICE_TYPE = "constitutional_court_justice";

async function servingJusticeIds(
  db: Db,
  field: "characterId" | "nppId",
  ids: readonly ObjectId[]
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await electedOfficialsCollection<Document>(db)
    .find(
      {
        officeType: COURT_JUSTICE_OFFICE_TYPE,
        seatsHeld: { $gt: 0 },
        [field]: { $in: ids as ObjectId[] },
      },
      { projection: { [field]: 1 } }
    )
    .toArray();
  return new Set(rows.map((row) => String(row[field])));
}

/** Characters who currently hold a serving Constitutional Court seat. */
export async function findServingJusticeCharacterIds(
  db: Db,
  characterIds: readonly ObjectId[]
): Promise<Set<string>> {
  return servingJusticeIds(db, "characterId", characterIds);
}

/** NPCs who currently hold a serving Constitutional Court seat. */
export async function findServingJusticeNppIds(
  db: Db,
  nppIds: readonly ObjectId[]
): Promise<Set<string>> {
  return servingJusticeIds(db, "nppId", nppIds);
}

/** True when the character holds a serving Constitutional Court seat. */
export async function isServingJusticeCharacter(db: Db, characterId: ObjectId): Promise<boolean> {
  const seat = await electedOfficialsCollection<Document>(db).findOne(
    {
      officeType: COURT_JUSTICE_OFFICE_TYPE,
      seatsHeld: { $gt: 0 },
      characterId,
    },
    { projection: { _id: 1 } }
  );
  return seat !== null;
}
