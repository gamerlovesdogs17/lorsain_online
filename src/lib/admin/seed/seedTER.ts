/**
 * Terena reference data covers the vacant fallback and the unshipped draft.
 * The world bootstrap independently enforces shipping-preset readiness.
 */
import { ObjectId, type Db, type Document } from "mongodb";
import type { PoliticalParty } from "@/lib/db/types/party";
import type { PartySeed } from "@/lib/seeds/reference/politicalParties";
import { getNextSequentialId } from "@/lib/db/sequentialId";
import { resolveSeedPartyTier } from "@/lib/seeds/defaultPartyTiers";
import { DEFAULT_SEED_PRESET } from "@/lib/db/collections/gameState";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { statesCollection } from "@/lib/db/repositories/states";
import { tierFor } from "@/lib/world/eraRoster";

const PRESET = "2027-default";
type Log = (message: string) => void;

export function seedsTerena(preset: string): boolean {
  return preset === "2028-default" || (preset === PRESET && tierFor(PRESET, "TER") !== "absent");
}

export async function seedTER(db: Db, reset: boolean, log: Log, preset: string): Promise<void> {
  if (!seedsTerena(preset)) return;
  await seedTERRegions(db, reset, log);
  await seedTERParties(db, log, preset);
}

export async function seedTERRegions(db: Db, reset: boolean, log: Log): Promise<void> {
  if (reset) {
    await statesCollection<Document>(db).deleteMany({ countryId: "TER" });
  }
  const { terRegions } = await import("@/lib/countries/ter/data/terRegions");
  const ops = terRegions.map((region) => {
    const { _id, ...regionData } = region;
    return { updateOne: { filter: { _id }, update: { $set: regionData }, upsert: true } };
  });
  if (ops.length > 0) await statesCollection(db).bulkWrite(ops, { ordered: false });
  log(`Seeded ${terRegions.length} TER provinces`);
}

export async function seedTERParties(db: Db, log: Log, preset?: string): Promise<void> {
  const { isPartyValidForPreset, prunePresetMismatchedDefaultParties } =
    await import("@/lib/seeds/ensureDefaultParties");
  const { terParties } = await import("@/lib/countries/ter/data/terParties");

  let activePreset = preset;
  if (!activePreset) {
    const gameState = await gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { preset: 1 } }
    );
    activePreset = gameState?.preset ?? DEFAULT_SEED_PRESET;
  }

  // Prune before filtering / gating so a preset downgrade does not strand
  // 2027-only Terena parties (see partySeederPresetHygiene.test.ts).
  await prunePresetMismatchedDefaultParties(db, terParties as PartySeed[], activePreset);

  if (!seedsTerena(activePreset)) {
    log(`Pruned TER parties for preset ${activePreset} (not on era roster)`);
    return;
  }

  const filtered = (terParties as PartySeed[]).filter((seed) =>
    isPartyValidForPreset(seed, activePreset!)
  );

  const now = new Date();
  for (const party of filtered) {
    const { seedOrder: _seedOrder, ...partyData } = party;
    const existing = await politicalPartiesCollection(db).findOne({
      abbreviation: party.abbreviation,
      countryId: party.countryId,
      isDefault: true,
    });

    if (existing) {
      await politicalPartiesCollection(db).updateOne(
        { _id: existing._id },
        { $set: { ...partyData, updatedAt: now } }
      );
    } else {
      const sequentialId = await getNextSequentialId(db, "party", party.countryId);
      const doc: PoliticalParty = {
        _id: new ObjectId(),
        sequentialId,
        ...partyData,
        tier: resolveSeedPartyTier(party, activePreset),
        transactionApprovalMode: partyData.transactionApprovalMode ?? "double",
        createdAt: now,
        updatedAt: now,
      } as PoliticalParty;
      await politicalPartiesCollection(db).insertOne(doc);
    }
  }
  log(`Seeded ${filtered.length}/${terParties.length} TER parties for preset ${activePreset}`);
}
