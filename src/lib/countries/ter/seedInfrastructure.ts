/**
 * Terena public infrastructure opens only in an untouched development world.
 * seedTerenaInfrastructure inserts native records once and preserves changed assets.
 */
import type { Db } from "mongodb";
import { stateResourceCapacityCollection } from "@/lib/db/repositories/stateResourceCapacity";
import { getEnergyPlantsCollection } from "@/lib/db/collections/energyPlants";
import { getInfraProjectsCollection } from "@/lib/db/collections/infraProjects";
import { assertTerenaOpeningWorld } from "./seedEconomy";
import { terenaInitialInfrastructure } from "./initialInfrastructure";
import { terenaOpeningId } from "./openingIds";

/** Opening public assets use existing native books and never grant treasury cash. */
export async function seedTerenaInfrastructure(db: Db, now: Date): Promise<void> {
  await assertTerenaOpeningWorld(db);
  const data = terenaInitialInfrastructure();
  await stateResourceCapacityCollection(db).bulkWrite(
    data.resources.map((row) => ({
      updateOne: {
        filter: { stateId: row.stateId },
        update: { $setOnInsert: { ...row, updatedAt: now } },
        upsert: true,
      },
    }))
  );
  await getEnergyPlantsCollection(db).bulkWrite(
    data.energy.map((row, index) => ({
      updateOne: {
        filter: { _id: terenaOpeningId("energy", String(index)) },
        update: { $setOnInsert: row },
        upsert: true,
      },
    }))
  );
  await getInfraProjectsCollection(db).bulkWrite(
    data.transport.map((row, index) => ({
      updateOne: {
        filter: { _id: terenaOpeningId("transport", String(index)) },
        update: { $setOnInsert: row },
        upsert: true,
      },
    }))
  );
}
