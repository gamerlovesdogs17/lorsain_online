import type { AnyBulkWriteOperation } from "mongodb";
import { terenaOpeningId } from "../../countries/ter/openingIds";
import { getNppsCollection } from "@/lib/db/collections/npps";
import type { NPP } from "@/lib/db/types/npp";
import type { Migration } from "../types";

/**
 * Backfill native political background on opening Terena NPP records so
 * nomination rolls derive union delegates and candidate eligibility from the
 * current native population instead of the opening-batch JSON at runtime.
 */
export const migration: Migration = {
  id: "2026-12-22-terena-npp-native-political-records",
  description:
    "Backfill terenaBackground on opening Terena NPP records from the canonical starting population.",
  idempotent: true,
  async execute(db, ctx) {
    const { default: figures } =
      await import("../../countries/ter/data/terena_starting_figures.json");
    const ops: AnyBulkWriteOperation<NPP>[] = figures.figures
      .filter((person): person is typeof person & { background: string } =>
        Boolean(person.background)
      )
      .map((person) => ({
        updateOne: {
          filter: {
            _id: terenaOpeningId("npp", person.id),
            countryId: "TER",
            terenaBackground: { $exists: false },
          },
          update: { $set: { terenaBackground: person.background } },
        },
      }));
    if (ctx.dryRun || ops.length === 0) {
      return { documentsScanned: ops.length, documentsUpdated: 0 };
    }
    const result = await (await getNppsCollection(db)).bulkWrite(ops, { ordered: false });
    return { documentsScanned: ops.length, documentsUpdated: result.modifiedCount };
  },
};
