import type { Db, Filter, ObjectId } from "mongodb";
import { nppsCollection } from "@/lib/db/repositories/npps";
import type { NPP, NPPGender } from "@/lib/db/types/npp";
import rawCatalogue from "@/lib/countries/ter/data/photographicPortraitCatalogue.json";
import {
  approvedTerenaPhotographicPortraits,
  isTerenaPhotographicPortraitPath,
  selectTerenaPhotographicPortrait,
  terenaPhotographicPortraitForSubject,
  validateTerenaPhotographicPortraitCatalogue,
  type TerenaPhotographicPortraitCatalogue,
  type TerenaPhotographicPortraitEntry,
} from "./catalogue";

export interface TerenaPortraitCatalogueState {
  catalogue: TerenaPhotographicPortraitCatalogue;
  problems: string[];
}

function bundledCatalogueState(): TerenaPortraitCatalogueState {
  const candidate = rawCatalogue as {
    version: string;
    status: string;
    licensingPolicy: string;
    entries: TerenaPhotographicPortraitEntry[];
  };
  const catalogue: TerenaPhotographicPortraitCatalogue = {
    version: candidate.version,
    status:
      candidate.status === "approved" || candidate.status === "provisional"
        ? candidate.status
        : "empty",
    licensingPolicy: candidate.licensingPolicy,
    entries: candidate.entries,
  };
  const problems = validateTerenaPhotographicPortraitCatalogue(candidate);
  return { catalogue, problems };
}

let cachedBundled: TerenaPortraitCatalogueState | null = null;

/** Bundled catalogue plus any validation problems found in the manifest. */
export function terenaPhotographicCatalogueState(): TerenaPortraitCatalogueState {
  if (!cachedBundled) cachedBundled = bundledCatalogueState();
  return cachedBundled;
}

export function bundledTerenaPhotographicCatalogue(): TerenaPhotographicPortraitCatalogue {
  return terenaPhotographicCatalogueState().catalogue;
}

/** Photographic path for a canonical opening figure, else the existing atlas path. */
export function resolveTerenaStartingPortrait(
  figureId: string,
  legacyPath: string | undefined,
  catalogue: TerenaPhotographicPortraitCatalogue = bundledTerenaPhotographicCatalogue()
): string | undefined {
  return terenaPhotographicPortraitForSubject(catalogue, figureId)?.path ?? legacyPath;
}

/** Deterministic photographic path for a newly generated Terena NPP. */
export function selectTerenaGeneratedPortrait(
  seed: string,
  gender: NPPGender,
  catalogue: TerenaPhotographicPortraitCatalogue = bundledTerenaPhotographicCatalogue()
): string | undefined {
  const portrait = selectTerenaPhotographicPortrait(catalogue, {
    seed,
    gender: gender === "female" ? "female" : "male",
  });
  return portrait?.path;
}

/** Photographic path for a generated NPP in the matching country, if any. */
export function selectGeneratedPortraitForCountry(
  countryId: string,
  seed: string,
  gender: NPPGender
): string | undefined {
  return countryId === "TER" ? selectTerenaGeneratedPortrait(seed, gender) : undefined;
}

export interface TerenaPortraitCoverage {
  totalActiveNpps: number;
  missing: number;
  legacyIllustrated: number;
  photographic: number;
  other: number;
  approvedPool: number;
  catalogueStatus: string;
  catalogueProblems: string[];
}

function portraitFolder(
  path: string | null | undefined
): "missing" | "legacy" | "photographic" | "other" {
  if (!path || !path.trim()) return "missing";
  if (isTerenaPhotographicPortraitPath(path)) return "photographic";
  if (path.startsWith("/portraits/terena/")) return "legacy";
  return "other";
}

/** Read-only coverage summary for Terena NPC portraits. */
export async function diagnoseTerenaPortraitCoverage(db: Db): Promise<TerenaPortraitCoverage> {
  const catalogueState = terenaPhotographicCatalogueState();
  const rows = await nppsCollection(db)
    .find({ countryId: "TER", retiredAt: null })
    .project<Pick<NPP, "avatarUrl">>({ avatarUrl: 1 })
    .toArray();
  const coverage: TerenaPortraitCoverage = {
    totalActiveNpps: rows.length,
    missing: 0,
    legacyIllustrated: 0,
    photographic: 0,
    other: 0,
    approvedPool: approvedTerenaPhotographicPortraits(catalogueState.catalogue).length,
    catalogueStatus: catalogueState.catalogue.status,
    catalogueProblems: catalogueState.problems,
  };
  for (const row of rows) {
    const folder = portraitFolder(row.avatarUrl);
    if (folder === "legacy") coverage.legacyIllustrated += 1;
    else if (folder === "photographic") coverage.photographic += 1;
    else if (folder === "missing") coverage.missing += 1;
    else coverage.other += 1;
  }
  return coverage;
}

const MISSING_AVATAR_FILTER = {
  $or: [{ avatarUrl: { $exists: false } }, { avatarUrl: null }, { avatarUrl: "" }],
} as Filter<NPP>;

export interface TerenaPortraitAssignmentResult {
  poolSize: number;
  scanned: number;
  assigned: number;
  skippedNoPool: number;
  dryRun: boolean;
}

/**
 * Assign deterministic photographic portraits to active Terena NPPs with no
 * avatar. Existing values, including human-uploaded character portraits, are
 * never overwritten.
 */
export async function assignMissingTerenaPortraits(
  db: Db,
  options: {
    dryRun?: boolean;
    limit?: number;
    catalogue?: TerenaPhotographicPortraitCatalogue;
  } = {}
): Promise<TerenaPortraitAssignmentResult> {
  const catalogue = options.catalogue ?? bundledTerenaPhotographicCatalogue();
  const approved = approvedTerenaPhotographicPortraits(catalogue);
  const dryRun = options.dryRun === true;
  if (approved.length === 0) {
    return { poolSize: 0, scanned: 0, assigned: 0, skippedNoPool: 0, dryRun };
  }
  let query = nppsCollection(db).find(
    { countryId: "TER", retiredAt: null, ...MISSING_AVATAR_FILTER },
    { projection: { _id: 1, gender: 1 } }
  );
  if (typeof options.limit === "number" && Number.isInteger(options.limit) && options.limit > 0) {
    query = query.limit(options.limit);
  }
  const rows = await query.toArray();
  const updates: Array<{
    updateOne: { filter: Record<string, unknown>; update: { $set: Record<string, unknown> } };
  }> = [];
  let skippedNoPool = 0;
  const now = new Date();
  for (const row of rows) {
    const path = selectTerenaPhotographicPortrait(catalogue, {
      seed: String(row._id),
      gender: row.gender === "female" ? "female" : row.gender === "male" ? "male" : "unknown",
    })?.path;
    if (!path) {
      skippedNoPool += 1;
      continue;
    }
    updates.push({
      updateOne: {
        filter: { _id: row._id, countryId: "TER", ...MISSING_AVATAR_FILTER },
        update: { $set: { avatarUrl: path, updatedAt: now } },
      },
    });
  }
  if (dryRun || updates.length === 0) {
    return { poolSize: approved.length, scanned: rows.length, assigned: 0, skippedNoPool, dryRun };
  }
  const result = await nppsCollection(db).bulkWrite(updates as never[]);
  return {
    poolSize: approved.length,
    scanned: rows.length,
    assigned: result.modifiedCount,
    skippedNoPool,
    dryRun,
  };
}

/** Replace one Terena NPP portrait with an approved catalogue portrait. */
export async function replaceTerenaPortrait(
  db: Db,
  options: {
    nppId: ObjectId;
    portraitId: string;
    dryRun?: boolean;
    catalogue?: TerenaPhotographicPortraitCatalogue;
  }
): Promise<{ ok: true; avatarUrl: string; dryRun: boolean } | { ok: false; error: string }> {
  const catalogue = options.catalogue ?? bundledTerenaPhotographicCatalogue();
  const entry = approvedTerenaPhotographicPortraits(catalogue).find(
    (candidate) => candidate.id === options.portraitId
  );
  if (!entry)
    return { ok: false, error: "Portrait is not in the approved photographic catalogue." };
  const npp = await nppsCollection(db).findOne(
    { _id: options.nppId, countryId: "TER" },
    { projection: { _id: 1 } }
  );
  if (!npp) return { ok: false, error: "Terena NPP not found." };
  const dryRun = options.dryRun === true;
  if (!dryRun) {
    await nppsCollection(db).updateOne(
      { _id: options.nppId, countryId: "TER" },
      { $set: { avatarUrl: entry.path, updatedAt: new Date() } }
    );
  }
  return { ok: true, avatarUrl: entry.path, dryRun };
}
