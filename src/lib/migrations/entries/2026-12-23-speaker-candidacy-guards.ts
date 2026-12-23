import type { Document } from "mongodb";
import { BOUNDED_NPC_CANDIDATE_GUARDS } from "@/lib/admin/seed/indexes/boundedNpcCandidates";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import type { Migration } from "../types";

const GUARD_NAME = "unique_active_player_or_unbounded_npc_candidate";
const PREVIOUS_FILTER = {
  status: "active",
  $or: [{ isNPP: { $in: [false, null] } }, { boundedNpcNomineeId: null }],
};

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonical(entry)}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
}

/** Exclude internal speakership candidacies from the public single-candidacy guard. */
export const migration: Migration = {
  id: "2026-12-23-speaker-candidacy-guards",
  description:
    "Replace the public single-candidacy guard so Terena speakership candidacies can coexist with a member's public candidacy.",
  idempotent: true,
  async execute(db, ctx) {
    const collection = electionCandidatesCollection<Document>(db);
    const guard = BOUNDED_NPC_CANDIDATE_GUARDS.find(([, , options]) => options.name === GUARD_NAME);
    if (!guard) throw new Error("Speaker candidacy guard spec is missing");
    const [, key, options] = guard;
    const indexes = await collection.indexes();
    const existing = indexes.find((row) => row.name === GUARD_NAME);
    if (
      existing &&
      existing.unique === true &&
      canonical(existing.key) === canonical(key) &&
      canonical(existing.partialFilterExpression) === canonical(options.partialFilterExpression)
    ) {
      return { documentsScanned: 1, documentsUpdated: 0 };
    }
    if (ctx.dryRun) return { documentsScanned: 1, documentsUpdated: 1 };
    if (existing) {
      const isPrevious =
        existing.unique === true &&
        canonical(existing.key) === canonical(key) &&
        canonical(existing.partialFilterExpression) === canonical(PREVIOUS_FILTER);
      if (!isPrevious) throw new Error("Unexpected candidacy guard; refusing to replace it");
      await collection.dropIndex(GUARD_NAME);
    }
    await collection.createIndex(key, options);
    return { documentsScanned: 1, documentsUpdated: 1 };
  },
};
