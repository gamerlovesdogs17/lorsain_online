import type { Db } from "mongodb";
import type { MacroMetricsDoc } from "@/lib/db/types/macroMetrics";
import { macroMetricsCollection } from "@/lib/db/repositories/macroMetrics";
import { regionDemographicsCollection } from "@/lib/db/repositories/regionDemographics";
import { assertTerenaOpeningWorld } from "./seedEconomy";
import { terenaPopulationRows } from "./population";

export async function seedTerenaPopulation(db: Db, now: Date): Promise<void> {
  await assertTerenaOpeningWorld(db);
  const rows = terenaPopulationRows(now);
  const metrics = macroMetricsCollection<MacroMetricsDoc>(db),
    demographics = regionDemographicsCollection(db);
  const ids = rows.map((row) => row.macro._id);
  const existing = await Promise.all([
    metrics.find({ _id: { $in: ids } }, { projection: { countryId: 1 } }).toArray(),
    demographics.find({ _id: { $in: ids } }, { projection: { countryId: 1 } }).toArray(),
  ]);
  if (existing.flat().some((row) => row.countryId !== "TER"))
    throw new Error("Population seed identity belongs to another country");
  await metrics.bulkWrite(
    rows.map(({ macro }) => ({
      updateOne: { filter: { _id: macro._id }, update: { $setOnInsert: macro }, upsert: true },
    }))
  );
  await demographics.bulkWrite(
    rows.map(({ demographics: row }) => ({
      updateOne: { filter: { _id: row._id }, update: { $setOnInsert: row }, upsert: true },
    }))
  );
}
