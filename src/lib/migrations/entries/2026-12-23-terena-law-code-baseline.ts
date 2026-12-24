import type { Db } from "mongodb";
import type { LegislationType } from "@/lib/db/types/legislation";
import type { Migration, MigrationResult } from "../types";
import { legislationTypesCollection } from "@/lib/db/repositories/legislationTypes";
import { statesCollection } from "@/lib/db/repositories/states";

/**
 * Install or complete the Terena law book in an existing Terena world. Each
 * step is idempotent: missing types, policies and baseline enacted laws are
 * added, while player-enacted laws and changed policy levels are preserved.
 */
export const migration: Migration = {
  id: "2026-12-23-terena-law-code-baseline",
  description:
    "Seed and reconcile Terena legislation types, baseline policies and enacted laws in existing Terena worlds.",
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

    const { getCatalog } = await import("@/lib/politicalLegislation/catalog");
    const { getProjectedPoliticalLegislationTypes } =
      await import("@/lib/admin/seed/seedPoliticalLegislation");
    const catalogue = getCatalog("TER", 2028);
    const ids = catalogue.map((law) => law.id);
    const collection = legislationTypesCollection<LegislationType>(db);
    const projected = getProjectedPoliticalLegislationTypes().filter(
      (type) => type.countryScope === "ter"
    );
    const projectedIds = [...new Set(projected.map((type) => type._id))];
    const existing = await collection.countDocuments({ _id: { $in: projectedIds } });
    const missingTypes = Math.max(0, projectedIds.length - existing);

    if (ctx.dryRun) {
      return {
        documentsScanned: ids.length,
        notes: [
          `Would install or complete ${catalogue.length} Terena laws (${missingTypes} missing types) and their baseline records.`,
        ],
      };
    }

    let typesInserted = 0;
    if (missingTypes > 0) {
      const result = await collection.bulkWrite(
        projected.map((type) => ({
          updateOne: { filter: { _id: type._id }, update: { $setOnInsert: type }, upsert: true },
        }))
      );
      typesInserted = result.upsertedCount;
    }

    const { getEraContext } = await import("@/lib/era/context");
    const { seedTerenaLegislationBaseline } =
      await import("@/lib/countries/ter/legislation/seedBaseline");
    const { year } = await getEraContext(db);
    const result = await seedTerenaLegislationBaseline(
      db,
      (message) => notes.push(message),
      Math.max(2028, year ?? 2028)
    );
    const inserted = typesInserted + result.policiesInserted + result.enactedInserted;
    notes.push(
      `Terena law book ${inserted > 0 ? "completed" : "already complete"}: ` +
        `${typesInserted} new types, ${result.policiesInserted} new policy records, ` +
        `${result.enactedInserted} new baseline enacted laws.`
    );
    return {
      documentsScanned: ids.length,
      ...(inserted > 0 ? { documentsInserted: inserted } : {}),
      notes,
    };
  },
};
