/**
 * Read-only helper for the Terena President's display name. Reads the same
 * elected-official seat that the executive overview resolves, without going
 * through an API route handler.
 */
import { getDb } from "@/lib/mongodb";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { resolveExecutiveHolder } from "@/lib/elections/resolveExecutiveHolder";

export interface TerenaPresidentName {
  name: string;
  party: string | null;
}

export async function readTerenaPresidentName(): Promise<TerenaPresidentName | null> {
  try {
    const db = await getDb();
    const official = await electedOfficialsCollection(db).findOne({
      countryId: "TER",
      officeType: "president",
    });
    const president = await resolveExecutiveHolder(db, official);
    if (!president?.characterName) return null;
    return {
      name: president.characterName,
      party: president.partyName ?? president.party ?? null,
    };
  } catch {
    return null;
  }
}
