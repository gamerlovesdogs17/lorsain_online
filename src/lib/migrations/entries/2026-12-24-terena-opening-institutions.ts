import type { Db } from "mongodb";
import type { Migration, MigrationResult } from "../types";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { statesCollection } from "@/lib/db/repositories/states";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { terenaAssemblyLeadershipTermsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipTerms";
import { terenaAssemblyLeadershipElectionsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipElections";
import { initializeTerenaOpeningInstitutions } from "@/lib/countries/ter/openingInstitutions";

/**
 * Complete the constitutional court bench and open the Assembly leadership
 * state for Terena worlds created before those steps ran during bootstrap.
 */
export const migration: Migration = {
  id: "2026-12-24-terena-opening-institutions",
  description:
    "Seat the canonical Terena Constitutional Court and establish opening Assembly Floor Leader and Whip terms and elections.",
  idempotent: true,
  async execute(db: Db, ctx): Promise<MigrationResult> {
    const [state, terenaState, courtRows, terms, elections] = await Promise.all([
      gameStateCollection(db).findOne(
        { _id: "current" },
        { projection: { preset: 1, currentTurn: 1 } }
      ),
      statesCollection(db).findOne({ countryId: "TER" }, { projection: { _id: 1 } }),
      electedOfficialsCollection(db).countDocuments({
        countryId: "TER",
        officeType: "constitutional_court_justice",
      }),
      terenaAssemblyLeadershipTermsCollection(db).countDocuments({ countryId: "TER" }),
      terenaAssemblyLeadershipElectionsCollection(db).countDocuments({ countryId: "TER" }),
    ]);
    if (state?.preset !== "2028-default" || !terenaState) {
      return { documentsScanned: 0, notes: ["No Terena 2028 world; skipped."] };
    }
    if (ctx.dryRun) {
      return {
        documentsScanned: courtRows + terms + elections,
        notes: [
          `Terena opening institutions: ${courtRows} court seats, ${terms} leadership terms and ${elections} leadership elections present.`,
          "Would seat missing canonical justices and open any missing Assembly leadership terms or contests.",
        ],
      };
    }
    const result = await initializeTerenaOpeningInstitutions(db, { now: new Date() });
    const leadership = result.leadership;
    const inserted =
      result.courtInserted + (leadership?.termsCreated ?? 0) + (leadership?.electionsOpened ?? 0);
    return {
      documentsScanned: courtRows + terms + elections,
      ...(inserted > 0 ? { documentsInserted: inserted } : {}),
      notes: [
        `Court seats now ${result.courtSeated}/9 (${result.courtInserted} inserted).`,
        `Leadership: ${leadership?.canonicalTermsCreated ?? 0} canonical terms, ${leadership?.termsCreated ?? 0} total terms created, ${leadership?.electionsOpened ?? 0} elections opened, ${leadership?.electionsCompleted ?? 0} completed.`,
      ],
    };
  },
};
