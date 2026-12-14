import type { Db } from "mongodb";
import type { MacroMetricsDoc } from "@/lib/db/types/macroMetrics";
import { macroMetricsCollection } from "@/lib/db/repositories/macroMetrics";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { assertTerenaOpeningWorld } from "./seedEconomy";
import { completeMacroBaseline, terenaOpeningLabour } from "./rules/labour";
import snapshot from "./data/terena_provisional_economy_2028.json";

/** Enrich complete native baselines; incomplete census inputs cannot become partial metric documents. */
export async function seedTerenaLabour(db: Db) {
  await assertTerenaOpeningWorld(db);
  const world = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const rows = terenaOpeningLabour(snapshot, world!.currentTurn);
  const collection = macroMetricsCollection<MacroMetricsDoc>(db);
  const baselines = await collection
    .find({ countryId: "TER", _id: { $in: rows.map((row) => row.id) } })
    .toArray();
  const usable = new Set(baselines.filter(completeMacroBaseline).map((row) => row._id));
  const eligible = rows.filter((row) => usable.has(row.id));
  const result = eligible.length
    ? await collection.bulkWrite(
        eligible.map((row) => ({
          updateOne: {
            filter: { _id: row.id, countryId: "TER", labourEmployment: { $exists: false } },
            update: { $set: { ...row.metrics, labourEmployment: row.employment } },
            upsert: false,
          },
        }))
      )
    : null;
  return {
    initialized: result?.modifiedCount ?? 0,
    missingBaselineIds: rows.filter((row) => !usable.has(row.id)).map((row) => row.id),
  };
}
