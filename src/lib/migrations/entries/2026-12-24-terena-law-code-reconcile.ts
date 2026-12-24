import type { Migration } from "../types";
import { migration as terenaLawCodeBaseline } from "./2026-12-23-terena-law-code-baseline";

/**
 * Reconcile the Terena law book after an interrupted or partial install. The
 * baseline migration skipped any world that already had one Terena type, so
 * this pass runs once on those worlds and completes missing records.
 */
export const migration: Migration = {
  id: "2026-12-24-terena-law-code-reconcile",
  description:
    "Complete missing Terena legislation policies and baseline laws in partially seeded worlds.",
  idempotent: true,
  execute: (db, ctx) => terenaLawCodeBaseline.execute(db, ctx),
};
