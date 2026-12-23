import type { Collection, Document } from "mongodb";
import { TERENA_ASSEMBLY_INSTITUTION_INDEXES } from "@/lib/admin/seed/indexes/terenaAssemblyInstitutions";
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
      ["terenaAssemblyBallots", db.collection("terenaAssemblyBallots")],
      ["terenaAssemblyLeadershipElections", db.collection("terenaAssemblyLeadershipElections")],
      ["terenaAssemblyLeadershipTerms", db.collection("terenaAssemblyLeadershipTerms")],
      ["terenaWhipRecommendations", db.collection("terenaWhipRecommendations")],
      ["terenaFloorLeaderPriorities", db.collection("terenaFloorLeaderPriorities")],
      ["terenaCensureMotions", db.collection("terenaCensureMotions")],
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
