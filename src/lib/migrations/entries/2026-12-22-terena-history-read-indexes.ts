import { createPlannedIndexes, type IndexPlan } from "../indexPlans";
import type { Migration } from "../types";

export const TERENA_HISTORY_INDEX_PLANS: readonly IndexPlan[] = [
  {
    collection: "elections",
    keys: { countryId: 1, status: 1, endTurn: 1 },
    options: { name: "elections_history_country_status_endTurn" },
  },
  {
    collection: "civilSocietyCivicEvents",
    keys: { countryId: 1, status: 1, endTurn: -1 },
    options: { name: "civilSocietyCivicEvents_history_country_status_endTurn" },
  },
  {
    collection: "civilSocietyOrganizations",
    keys: { countryId: 1, status: 1 },
    options: { name: "civilSocietyOrganizations_country_status" },
  },
];

/** Indexes used by the Terena history and archive read model. */
export const migration: Migration = {
  id: "2026-12-22-terena-history-read-indexes",
  description:
    "Indexes for resolved election history, civil society milestones and organization counts.",
  idempotent: true,
  async execute(db, ctx) {
    return createPlannedIndexes(db, ctx.dryRun, TERENA_HISTORY_INDEX_PLANS);
  },
};
