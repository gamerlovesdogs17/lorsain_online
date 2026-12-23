import type { Collection, Document } from "mongodb";
import { TERENA_ASSEMBLY_INSTITUTION_INDEXES } from "@/lib/admin/seed/indexes/terenaAssemblyInstitutions";
import { terenaAssemblyBallotsCollection } from "@/lib/db/repositories/terenaAssemblyBallots";
import { terenaAssemblyCommitteesCollection } from "@/lib/db/repositories/terenaAssemblyCommittees";
import { terenaAssemblyLeadershipElectionsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipElections";
import { terenaAssemblyLeadershipTermsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipTerms";
import { terenaCensureMotionsCollection } from "@/lib/db/repositories/terenaCensureMotions";
import { terenaFloorLeaderPrioritiesCollection } from "@/lib/db/repositories/terenaFloorLeaderPriorities";
import { terenaWhipRecommendationsCollection } from "@/lib/db/repositories/terenaWhipRecommendations";
import type { Migration, MigrationResult } from "../types";

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonical(entry)}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
}

/** Create the new Terena Assembly institution, censure and ballot indexes on existing worlds. */
export const migration: Migration = {
  id: "2026-12-23-terena-assembly-institution-indexes",
  description:
    "Create indexes for Terena Assembly leadership, censure motions and human ballots on existing worlds.",
  idempotent: true,
  async execute(db, ctx): Promise<MigrationResult> {
    const notes: string[] = [];
    let created = 0;
    const collections: Array<[string, Collection<Document>]> = [
      ["terenaAssemblyBallots", terenaAssemblyBallotsCollection<Document>(db)],
      ["terenaAssemblyCommittees", terenaAssemblyCommitteesCollection<Document>(db)],
      [
        "terenaAssemblyLeadershipElections",
        terenaAssemblyLeadershipElectionsCollection<Document>(db),
      ],
      ["terenaAssemblyLeadershipTerms", terenaAssemblyLeadershipTermsCollection<Document>(db)],
      ["terenaWhipRecommendations", terenaWhipRecommendationsCollection<Document>(db)],
      ["terenaFloorLeaderPriorities", terenaFloorLeaderPrioritiesCollection<Document>(db)],
      ["terenaCensureMotions", terenaCensureMotionsCollection<Document>(db)],
    ];
    for (const [collectionName, collection] of collections) {
      const specs = TERENA_ASSEMBLY_INSTITUTION_INDEXES.filter(([name]) => name === collectionName);
      let indexes: Array<{ name?: string }> = [];
      try {
        indexes = await collection.indexes();
      } catch (error) {
        const code = (error as { code?: number }).code;
        if (code !== 26) throw error;
      }
      const existing = new Set(indexes.map((row) => row.name ?? ""));
      for (const [, key, options] of specs) {
        const name = options.name ?? canonical(key);
        if (existing.has(name)) continue;
        if (ctx.dryRun) {
          notes.push(`would create ${collectionName}.${name}`);
        } else {
          await collection.createIndex(key, options);
        }
        created += 1;
      }
    }
    return { documentsUpdated: created, notes };
  },
};
