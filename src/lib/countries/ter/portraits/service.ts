import type { Db, Document, Filter, ObjectId } from "mongodb";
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
  reservePool: number;
  missingBeforeReplacement: number;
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
    reservePool: approvedTerenaPhotographicPortraits(catalogueState.catalogue).filter(
      (entry) => !entry.subjectId
    ).length,
    missingBeforeReplacement: 0,
  };
  for (const row of rows) {
    const folder = portraitFolder(row.avatarUrl);
    if (folder === "legacy") coverage.legacyIllustrated += 1;
    else if (folder === "photographic") coverage.photographic += 1;
    else if (folder === "missing") coverage.missing += 1;
    else coverage.other += 1;
  }
  coverage.missingBeforeReplacement = coverage.missing + coverage.legacyIllustrated;
  return coverage;
}

const MISSING_AVATAR_CLAUSES: Filter<Document>[] = [
  { avatarUrl: { $exists: false } },
  { avatarUrl: null },
  { avatarUrl: "" },
];
const MISSING_AVATAR_FILTER = { $or: MISSING_AVATAR_CLAUSES } as Filter<NPP>;

export interface TerenaPortraitAssignmentResult {
  poolSize: number;
  scanned: number;
  assigned: number;
  skippedNoPool: number;
  dryRun: boolean;
  missing: number;
  legacyIllustrated: number;
  reservePool: number;
}

export type TerenaPortraitTargetMode = "missing" | "missing-and-illustrated" | "all-non-human";

const LEGACY_AVATAR_FILTER = { avatarUrl: { $regex: "^/portraits/terena/" } };

function targetAvatarFilter(mode: TerenaPortraitTargetMode): Filter<NPP> {
  if (mode === "all-non-human") {
    return {
      $or: [
        ...MISSING_AVATAR_CLAUSES,
        LEGACY_AVATAR_FILTER,
        { avatarUrl: { $not: { $regex: "^/portraits/terena-photo/" } } },
      ],
    } as Filter<NPP>;
  }
  if (mode === "missing-and-illustrated") {
    return { $or: [...MISSING_AVATAR_CLAUSES, LEGACY_AVATAR_FILTER] } as Filter<NPP>;
  }
  return MISSING_AVATAR_FILTER;
}

function genderForPortrait(value: unknown): "female" | "male" | "unknown" {
  return value === "female" ? "female" : value === "male" ? "male" : "unknown";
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
    includeRetired?: boolean;
    catalogue?: TerenaPhotographicPortraitCatalogue;
  } = {}
): Promise<TerenaPortraitAssignmentResult> {
  const catalogue = options.catalogue ?? bundledTerenaPhotographicCatalogue();
  const approved = approvedTerenaPhotographicPortraits(catalogue);
  const dryRun = options.dryRun === true;
  const reservePool = approved.filter((entry) => !entry.subjectId).length;
  if (approved.length === 0) {
    return {
      poolSize: 0,
      scanned: 0,
      assigned: 0,
      skippedNoPool: 0,
      dryRun,
      missing: 0,
      legacyIllustrated: 0,
      reservePool,
    };
  }
  let query = nppsCollection(db).find(
    {
      countryId: "TER",
      ...(options.includeRetired ? {} : { retiredAt: null }),
      ...MISSING_AVATAR_FILTER,
    },
    { projection: { _id: 1, gender: 1, avatarUrl: 1 } }
  );
  if (typeof options.limit === "number" && Number.isInteger(options.limit) && options.limit > 0) {
    query = query.limit(options.limit);
  }
  const rows = await query.toArray();
  const updates: Array<{
    updateOne: { filter: Record<string, unknown>; update: { $set: Record<string, unknown> } };
  }> = [];
  let skippedNoPool = 0;
  let missing = 0;
  const legacyIllustrated = 0;
  const now = new Date();
  for (const row of rows) {
    const folder = row.avatarUrl ? "other" : "missing";
    if (folder === "missing") missing += 1;
    const path = selectTerenaPhotographicPortrait(catalogue, {
      seed: String(row._id),
      gender: genderForPortrait(row.gender),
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
    return {
      poolSize: approved.length,
      scanned: rows.length,
      assigned: 0,
      skippedNoPool,
      dryRun,
      missing,
      legacyIllustrated,
      reservePool,
    };
  }
  const result = await nppsCollection(db).bulkWrite(updates as never[]);
  return {
    poolSize: approved.length,
    scanned: rows.length,
    assigned: result.modifiedCount,
    skippedNoPool,
    dryRun,
    missing,
    legacyIllustrated,
    reservePool,
  };
}

/**
 * Assign or repair Terena NPC portraits. Only the NPP repository is touched;
 * human characters and uploaded portraits are never read or changed.
 */
export async function assignTerenaPhotographicPortraits(
  db: Db,
  options: {
    mode?: TerenaPortraitTargetMode;
    dryRun?: boolean;
    limit?: number;
    includeRetired?: boolean;
    catalogue?: TerenaPhotographicPortraitCatalogue;
  } = {}
): Promise<TerenaPortraitAssignmentResult> {
  const mode = options.mode ?? "missing";
  const catalogue = options.catalogue ?? bundledTerenaPhotographicCatalogue();
  const approved = approvedTerenaPhotographicPortraits(catalogue);
  const dryRun = options.dryRun === true;
  const reservePool = approved.filter((entry) => !entry.subjectId).length;
  if (approved.length === 0) {
    return {
      poolSize: 0,
      scanned: 0,
      assigned: 0,
      skippedNoPool: 0,
      dryRun,
      missing: 0,
      legacyIllustrated: 0,
      reservePool,
    };
  }
  const avatarFilter = targetAvatarFilter(mode);
  const baseFilter: Filter<NPP> = {
    countryId: "TER",
    ...(options.includeRetired ? {} : { retiredAt: null }),
    $and: [avatarFilter],
  };
  let query = nppsCollection(db).find(baseFilter, {
    projection: { _id: 1, gender: 1, avatarUrl: 1 },
  });
  if (typeof options.limit === "number" && Number.isInteger(options.limit) && options.limit > 0) {
    query = query.limit(options.limit);
  }
  const rows = await query.toArray();
  let skippedNoPool = 0;
  let missing = 0;
  let legacyIllustrated = 0;
  const now = new Date();
  const updates: Array<{
    updateOne: { filter: Record<string, unknown>; update: { $set: Record<string, unknown> } };
  }> = [];
  for (const row of rows) {
    const path = typeof row.avatarUrl === "string" ? row.avatarUrl : "";
    if (!path) missing += 1;
    else if (path.startsWith("/portraits/terena/")) legacyIllustrated += 1;
    const selected = selectTerenaPhotographicPortrait(catalogue, {
      seed: String(row._id),
      gender: genderForPortrait(row.gender),
    })?.path;
    if (!selected) {
      skippedNoPool += 1;
      continue;
    }
    updates.push({
      updateOne: {
        filter: { _id: row._id, countryId: "TER" },
        update: { $set: { avatarUrl: selected, updatedAt: now } },
      },
    });
  }
  if (dryRun || updates.length === 0) {
    return {
      poolSize: approved.length,
      scanned: rows.length,
      assigned: 0,
      skippedNoPool,
      dryRun,
      missing,
      legacyIllustrated,
      reservePool,
    };
  }
  const result = await nppsCollection(db).bulkWrite(updates as never[]);
  return {
    poolSize: approved.length,
    scanned: rows.length,
    assigned: result.modifiedCount,
    skippedNoPool,
    dryRun,
    missing,
    legacyIllustrated,
    reservePool,
  };
}

export interface TerenaPortraitRepairResult {
  missing: TerenaPortraitAssignmentResult;
  illustrated: TerenaPortraitAssignmentResult;
  coverageBefore: TerenaPortraitCoverage;
  coverageAfter: TerenaPortraitCoverage;
}

/** Administrator repair: fill missing NPC portraits, optionally replace atlas art, then report coverage. */
export async function repairTerenaPortraits(
  db: Db,
  options: {
    replaceIllustrated?: boolean;
    includeRetired?: boolean;
    dryRun?: boolean;
    limit?: number;
    catalogue?: TerenaPhotographicPortraitCatalogue;
  } = {}
): Promise<TerenaPortraitRepairResult> {
  const catalogue = options.catalogue ?? bundledTerenaPhotographicCatalogue();
  const coverageBefore = await diagnoseTerenaPortraitCoverage(db);
  const missing = await assignMissingTerenaPortraits(db, {
    dryRun: options.dryRun,
    limit: options.limit,
    includeRetired: options.includeRetired,
    catalogue,
  });
  const approved = approvedTerenaPhotographicPortraits(catalogue);
  const illustrated = options.replaceIllustrated
    ? await assignTerenaPhotographicPortraits(db, {
        mode: "missing-and-illustrated",
        dryRun: options.dryRun,
        limit: options.limit,
        includeRetired: options.includeRetired,
        catalogue,
      })
    : {
        poolSize: approved.length,
        scanned: 0,
        assigned: 0,
        skippedNoPool: 0,
        dryRun: options.dryRun === true,
        missing: 0,
        legacyIllustrated: 0,
        reservePool: approved.filter((entry) => !entry.subjectId).length,
      };
  return {
    missing,
    illustrated,
    coverageBefore,
    coverageAfter: options.dryRun ? coverageBefore : await diagnoseTerenaPortraitCoverage(db),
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
