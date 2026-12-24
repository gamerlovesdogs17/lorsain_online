import type { Db } from "mongodb";
import type { LegislationType } from "@/lib/db/types/legislation";
import type { Migration, MigrationResult } from "../types";
import { getEraContext } from "@/lib/era/context";
import { getCatalog } from "@/lib/politicalLegislation/catalog";
import { getProjectedPoliticalLegislationTypes } from "@/lib/admin/seed/seedPoliticalLegislation";
import { legislationTypesCollection } from "@/lib/db/repositories/legislationTypes";
import { statesCollection } from "@/lib/db/repositories/states";
import { seedTerenaLegislationBaseline } from "@/lib/countries/ter/legislation/seedBaseline";

/**
 * Install the Terena law book in an existing Terena world. Worlds seeded
 * before the catalogue existed have the Assembly but no TER legislation types,
 * policy records or baseline enacted laws. Runs once; skips when any Terena
 * type is already present.
 */
export const migration: Migration = {
  id: "2026-12-23-terena-law-code-baseline",
  description:
    "Seed Terena legislation types, baseline policies and enacted laws into existing Terena worlds.",
  idempotent: true,
  async execute(db: Db, ctx): Promise<MigrationResult> {
    const notes: string[] = [];
    const terenaState = await statesCollection(db).findOne(
      { countryId: "TER" },
      { projection: { _id: 1 } }
    );
    if (!terenaState) {
      return { documentsScanned: 0, notes: ["No Terena state record; skipped."] };
    }

    const catalogue = getCatalog("TER", 2028);
    const ids = catalogue.map((law) => law.id);
    const collection = legislationTypesCollection<LegislationType>(db);
    const existing = await collection.countDocuments({ _id: { $in: ids } });
    if (existing > 0) {
      return {
        documentsScanned: ids.length,
        notes: [`Terena law book already present (${existing} types); skipped.`],
      };
    }

    if (ctx.dryRun) {
      return {
        documentsScanned: ids.length,
        notes: [`Would seed ${catalogue.length} Terena laws and their baseline records.`],
      };
    }

    const projected = getProjectedPoliticalLegislationTypes().filter(
      (type) => type.countryScope === "ter"
    );
    if (projected.length > 0) {
      await collection.bulkWrite(
        projected.map((type) => ({
          updateOne: { filter: { _id: type._id }, update: { $setOnInsert: type }, upsert: true },
        }))
      );
    }

    const { year } = await getEraContext(db);
    const result = await seedTerenaLegislationBaseline(
      db,
      (message) => notes.push(message),
      Math.max(2028, year ?? 2028)
    );
    notes.push(
      `Installed ${projected.length} Terena types, ${result.policies} policy records and ${result.enacted} baseline enacted laws.`
    );
    return {
      documentsScanned: ids.length,
      documentsInserted: projected.length + result.policies + result.enacted,
      notes,
    };
  },
};
