import { ObjectId, type Db, type Document, type Filter } from "mongodb";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { caucusesCollection } from "@/lib/db/repositories/caucuses";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { statePartyOrgCollection } from "@/lib/db/repositories/statePartyOrg";
import { terenaAssemblyCommitteesCollection } from "@/lib/db/repositories/terenaAssemblyCommittees";
import { terenaAssemblyLeadershipTermsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipTerms";
import type { NPP } from "@/lib/db/types/npp";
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
    illustrativeLikenessNotice?: string;
    entries: TerenaPhotographicPortraitEntry[];
  };
  const catalogue: TerenaPhotographicPortraitCatalogue = {
    version: candidate.version,
    status:
      candidate.status === "approved" || candidate.status === "provisional"
        ? candidate.status
        : "empty",
    licensingPolicy: candidate.licensingPolicy,
    ...(typeof candidate.illustrativeLikenessNotice === "string"
      ? { illustrativeLikenessNotice: candidate.illustrativeLikenessNotice }
      : {}),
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

/** Photographic path for a canonical opening figure; no illustrated fallback. */
export function resolveTerenaStartingPortrait(
  figureId: string,
  _legacyPath: string | undefined,
  catalogue: TerenaPhotographicPortraitCatalogue = bundledTerenaPhotographicCatalogue()
): string | undefined {
  return (
    terenaPhotographicPortraitForSubject(catalogue, figureId)?.path ??
    selectTerenaPhotographicPortrait(catalogue, { seed: `opening:${figureId}` })?.path
  );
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
  /** Active NPCs holding a qualifying leadership or candidacy role. */
  qualifyingNpps: number;
  /** Qualifying officeholders with a missing or illustrated portrait. */
  qualifyingMissing: number;
  /** Ordinary NPCs without any portrait; they remain portraitless by policy. */
  portraitlessOrdinary: number;
  /** Ordinary NPCs that already have a photographic portrait, such as established opening figures. */
  photographicOrdinary: number;
}

export interface TerenaLeadershipHolderSet {
  ids: Set<string>;
  institutions: Record<string, number>;
}

function portraitFolder(
  path: string | null | undefined
): "missing" | "legacy" | "photographic" | "other" {
  if (!path || !path.trim()) return "missing";
  if (isTerenaPhotographicPortraitPath(path)) return "photographic";
  if (path.startsWith("/portraits/terena/")) return "legacy";
  return "other";
}

function addHolderId(target: Set<string> | null, value: unknown): void {
  if (target === null) return;
  if (value instanceof ObjectId) {
    target.add(value.toHexString());
    return;
  }
  if (typeof value !== "string") return;
  if (value.startsWith("player:")) return;
  const hex = value.startsWith("npp:") ? value.slice(4) : value;
  if (/^[a-f0-9]{24}$/i.test(hex)) target.add(hex.toLowerCase());
}

/**
 * Bounded read of current Terena officeholders, institutional leaders, party and
 * faction officers, and active major-election candidates. Ordinary members are
 * not included.
 */
export async function loadTerenaLeadershipHolderIds(db: Db): Promise<TerenaLeadershipHolderSet> {
  const raw = new Map<string, Set<string>>();
  const addTo = (institution: string, value: unknown) => {
    let set = raw.get(institution);
    if (!set) {
      set = new Set<string>();
      raw.set(institution, set);
    }
    addHolderId(set, value);
  };
  const [officials, cabinet, committees, terms, parties, caucuses, stateParties, activeElections] =
    await Promise.all([
      electedOfficialsCollection<{
        officeType?: string;
        nppId?: ObjectId | null;
        vacatedAt?: Date | null;
      }>(db)
        .find(
          {
            countryId: "TER",
            officeType: {
              $in: ["president", "speaker", "governor", "constitutional_court_justice"],
            },
            nppId: { $ne: null },
            $or: [{ vacatedAt: { $exists: false } }, { vacatedAt: null }],
          },
          { projection: { nppId: 1, officeType: 1 } }
        )
        .toArray(),
      cabinetMembersCollection<{ nppId?: ObjectId | null }>(db)
        .find({ countryId: "TER", nppId: { $ne: null } }, { projection: { nppId: 1 } })
        .toArray(),
      terenaAssemblyCommitteesCollection<{ chair?: { memberId?: string } | null }>(db)
        .find({}, { projection: { chair: 1 } })
        .toArray(),
      terenaAssemblyLeadershipTermsCollection<{ nppId?: ObjectId | null }>(db)
        .find(
          {
            countryId: "TER",
            nppId: { $ne: null },
            $or: [{ endedTurn: { $exists: false } }, { endedTurn: null }],
          },
          { projection: { nppId: 1 } }
        )
        .toArray(),
      politicalPartiesCollection<{ chairNppId?: ObjectId | null }>(db)
        .find({ countryId: "TER" }, { projection: { chairNppId: 1 } })
        .toArray(),
      caucusesCollection<{ chairNppId?: ObjectId | null }>(db)
        .find({ countryId: "TER" }, { projection: { chairNppId: 1 } })
        .toArray(),
      statePartyOrgCollection<{
        chairId?: ObjectId | null;
        viceChairId?: ObjectId | null;
        treasurerId?: ObjectId | null;
        chairNppId?: ObjectId | null;
      }>(db)
        .find(
          { countryId: "TER" },
          { projection: { chairId: 1, viceChairId: 1, treasurerId: 1, chairNppId: 1 } }
        )
        .toArray(),
      electionsCollection<{
        _id: ObjectId;
        seatId?: string;
        kind?: string;
        officeType?: string;
        terenaSpeakerElection?: unknown;
      }>(db)
        .find(
          { countryId: "TER", status: { $in: ["upcoming", "active"] } },
          { projection: { seatId: 1, kind: 1, officeType: 1, terenaSpeakerElection: 1 } }
        )
        .toArray(),
    ]);
  for (const row of officials) {
    const office = row.officeType;
    const institution =
      office === "president"
        ? "executive"
        : office === "speaker"
          ? "assemblyLeadership"
          : office === "governor"
            ? "governors"
            : "judiciary";
    addTo(institution, row.nppId);
  }
  for (const row of cabinet) addTo("cabinet", row.nppId);
  for (const row of committees) addTo("committees", row.chair?.memberId);
  for (const row of terms) addTo("assemblyLeadership", row.nppId);
  for (const row of parties) addTo("partyLeadership", row.chairNppId);
  for (const row of caucuses) addTo("factionLeadership", row.chairNppId);
  for (const row of stateParties) {
    addTo("provincialPartyLeadership", row.chairNppId);
    if (!row.chairNppId) addTo("provincialPartyLeadership", row.chairId);
    if (!row.chairNppId) addTo("provincialPartyLeadership", row.viceChairId);
    if (!row.chairNppId) addTo("provincialPartyLeadership", row.treasurerId);
  }
  const majorElections = activeElections.filter(
    (election) =>
      election.terenaSpeakerElection != null ||
      /president|speaker/i.test(
        `${election.seatId ?? ""} ${election.kind ?? ""} ${election.officeType ?? ""}`
      )
  );
  if (majorElections.length > 0) {
    const candidates = await electionCandidatesCollection<{ nppId?: ObjectId | null }>(db)
      .find(
        {
          electionId: { $in: majorElections.map((election) => election._id) },
          status: "active",
          nppId: { $ne: null },
        },
        { projection: { nppId: 1 } }
      )
      .toArray();
    for (const row of candidates) addTo("electionCandidates", row.nppId);
  }
  const rawIds = new Set<string>();
  for (const set of raw.values()) for (const id of set) rawIds.add(id);
  if (rawIds.size === 0) return { ids: new Set(), institutions: {} };
  const existing = await nppsCollection(db)
    .find(
      {
        _id: { $in: [...rawIds].map((hex) => new ObjectId(hex)) },
        countryId: "TER",
        retiredAt: null,
      },
      { projection: { _id: 1 } }
    )
    .toArray();
  const existingIds = new Set(existing.map((row) => row._id.toHexString()));
  const ids = new Set<string>();
  const institutions: Record<string, number> = {};
  for (const [institution, set] of raw) {
    const present = [...set].filter((id) => existingIds.has(id));
    if (present.length === 0) continue;
    institutions[institution] = present.length;
    for (const id of present) ids.add(id);
  }
  return { ids, institutions };
}

/** Read-only coverage summary for Terena NPC portraits. */
export async function diagnoseTerenaPortraitCoverage(db: Db): Promise<TerenaPortraitCoverage> {
  const catalogueState = terenaPhotographicCatalogueState();
  const rows = await nppsCollection(db)
    .find({ countryId: "TER", retiredAt: null })
    .project<Pick<NPP, "_id" | "avatarUrl">>({ _id: 1, avatarUrl: 1 })
    .toArray();
  const holders = await loadTerenaLeadershipHolderIds(db);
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
    qualifyingNpps: 0,
    qualifyingMissing: 0,
    portraitlessOrdinary: 0,
    photographicOrdinary: 0,
  };
  for (const row of rows) {
    const folder = portraitFolder(row.avatarUrl);
    const qualifying = holders.ids.has(row._id.toHexString());
    if (qualifying) coverage.qualifyingNpps += 1;
    if (folder === "legacy") coverage.legacyIllustrated += 1;
    else if (folder === "photographic") coverage.photographic += 1;
    else if (folder === "missing") coverage.missing += 1;
    else coverage.other += 1;
    if (qualifying && (folder === "missing" || folder === "legacy"))
      coverage.qualifyingMissing += 1;
    if (!qualifying && folder === "missing") coverage.portraitlessOrdinary += 1;
    if (!qualifying && folder === "photographic") coverage.photographicOrdinary += 1;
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

/** Current approved-photo usage across active Terena NPCs, for balancing assignments. */
async function loadPortraitUsage(db: Db): Promise<Map<string, number>> {
  const rows = await nppsCollection(db)
    .find({ countryId: "TER", retiredAt: null })
    .project<Pick<NPP, "avatarUrl">>({ avatarUrl: 1 })
    .toArray();
  const usage = new Map<string, number>();
  for (const row of rows) {
    const id = avatarPortraitId(row.avatarUrl);
    if (id) usage.set(id, (usage.get(id) ?? 0) + 1);
  }
  return usage;
}

function avatarPortraitId(path: string | null | undefined): string | null {
  if (typeof path !== "string") return null;
  const match = /^\/portraits\/terena-photo\/(TER-P-\d{4})\.webp$/.exec(path);
  return match?.[1] ?? null;
}

/**
 * Assign deterministic photographic portraits to active Terena NPPs with no
 * avatar. Existing values, including human-uploaded character portraits, are
 * never overwritten.
 */
async function qualifyingPortraitIdFilter(
  db: Db,
  extraQualifyingIds?: ReadonlySet<string>
): Promise<Filter<NPP> | null> {
  const holders = await loadTerenaLeadershipHolderIds(db);
  if (extraQualifyingIds) for (const id of extraQualifyingIds) holders.ids.add(id);
  if (holders.ids.size === 0) return null;
  return { _id: { $in: [...holders.ids].map((hex) => new ObjectId(hex)) } } as Filter<NPP>;
}

/**
 * Assign deterministic photographic portraits to active Terena NPPs with no
 * avatar. Existing values, including human-uploaded character portraits, are
 * never overwritten. `qualifyingOnly` limits assignment to current leadership
 * holders and explicit extra ids so ordinary NPCs stay portraitless.
 */
export async function assignMissingTerenaPortraits(
  db: Db,
  options: {
    dryRun?: boolean;
    limit?: number;
    includeRetired?: boolean;
    qualifyingOnly?: boolean;
    extraQualifyingIds?: ReadonlySet<string>;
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
  const qualifyingFilter = options.qualifyingOnly
    ? await qualifyingPortraitIdFilter(db, options.extraQualifyingIds)
    : null;
  if (options.qualifyingOnly && !qualifyingFilter) {
    return {
      poolSize: approved.length,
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
      ...(qualifyingFilter ?? {}),
    },
    { projection: { _id: 1, gender: 1, avatarUrl: 1 } }
  );
  if (typeof options.limit === "number" && Number.isInteger(options.limit) && options.limit > 0) {
    query = query.limit(options.limit);
  }
  const rows = await query.toArray();
  const usage = await loadPortraitUsage(db);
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
    const entry = selectTerenaPhotographicPortrait(catalogue, {
      seed: String(row._id),
      gender: genderForPortrait(row.gender),
      usage,
    });
    const path = entry?.path;
    if (!path || !entry) {
      skippedNoPool += 1;
      continue;
    }
    usage.set(entry.id, (usage.get(entry.id) ?? 0) + 1);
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
    qualifyingOnly?: boolean;
    extraQualifyingIds?: ReadonlySet<string>;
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
  const qualifyingFilter = options.qualifyingOnly
    ? await qualifyingPortraitIdFilter(db, options.extraQualifyingIds)
    : null;
  if (options.qualifyingOnly && !qualifyingFilter) {
    return {
      poolSize: approved.length,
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
    $and: qualifyingFilter ? [avatarFilter, qualifyingFilter] : [avatarFilter],
  };
  let query = nppsCollection(db).find(baseFilter, {
    projection: { _id: 1, gender: 1, avatarUrl: 1 },
  });
  if (typeof options.limit === "number" && Number.isInteger(options.limit) && options.limit > 0) {
    query = query.limit(options.limit);
  }
  const rows = await query.toArray();
  const usage = await loadPortraitUsage(db);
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
    const entry = selectTerenaPhotographicPortrait(catalogue, {
      seed: String(row._id),
      gender: genderForPortrait(row.gender),
      usage,
    });
    const selected = entry?.path;
    if (!selected || !entry) {
      skippedNoPool += 1;
      continue;
    }
    usage.set(entry.id, (usage.get(entry.id) ?? 0) + 1);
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
    includeOrdinary?: boolean;
    dryRun?: boolean;
    limit?: number;
    catalogue?: TerenaPhotographicPortraitCatalogue;
  } = {}
): Promise<TerenaPortraitRepairResult> {
  const catalogue = options.catalogue ?? bundledTerenaPhotographicCatalogue();
  const qualifyingOnly = options.includeOrdinary !== true;
  const coverageBefore = await diagnoseTerenaPortraitCoverage(db);
  const missing = await assignMissingTerenaPortraits(db, {
    dryRun: options.dryRun,
    limit: options.limit,
    includeRetired: options.includeRetired,
    qualifyingOnly,
    catalogue,
  });
  const approved = approvedTerenaPhotographicPortraits(catalogue);
  const illustrated = options.replaceIllustrated
    ? await assignTerenaPhotographicPortraits(db, {
        mode: "missing-and-illustrated",
        dryRun: options.dryRun,
        limit: options.limit,
        includeRetired: options.includeRetired,
        qualifyingOnly,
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

export interface TerenaLeadershipPortraitReconciliation {
  holders: number;
  missingBefore: number;
  assigned: number;
  wouldAssign: number;
  alreadyPhotographic: number;
  institutions?: Record<string, number>;
}

/**
 * Bounded reconciliation for qualifying officeholders, party and faction
 * officers, and major-election candidates. Fills portraits that are missing or
 * still illustrated without changing existing photographic or human records.
 */
export async function reconcileTerenaLeadershipPortraits(
  db: Db,
  options: { now?: Date; catalogue?: TerenaPhotographicPortraitCatalogue; dryRun?: boolean } = {}
): Promise<TerenaLeadershipPortraitReconciliation> {
  const catalogue = options.catalogue ?? bundledTerenaPhotographicCatalogue();
  if (approvedTerenaPhotographicPortraits(catalogue).length === 0) {
    return { holders: 0, missingBefore: 0, assigned: 0, wouldAssign: 0, alreadyPhotographic: 0 };
  }
  const holders = await loadTerenaLeadershipHolderIds(db);
  const holderIds = holders.ids;
  if (holderIds.size === 0) {
    return { holders: 0, missingBefore: 0, assigned: 0, wouldAssign: 0, alreadyPhotographic: 0 };
  }
  const rows = await nppsCollection(db)
    .find({
      _id: { $in: [...holderIds].map((hex) => new ObjectId(hex)) },
      countryId: "TER",
      retiredAt: null,
    })
    .project<Pick<NPP, "_id" | "avatarUrl" | "gender">>({ _id: 1, avatarUrl: 1, gender: 1 })
    .toArray();
  const targets = rows.filter((row) => {
    const folder = portraitFolder(row.avatarUrl);
    return folder === "missing" || folder === "legacy";
  });
  const alreadyPhotographic = rows.filter(
    (row) => portraitFolder(row.avatarUrl) === "photographic"
  ).length;
  if (targets.length === 0) {
    return {
      holders: rows.length,
      missingBefore: 0,
      assigned: 0,
      wouldAssign: 0,
      alreadyPhotographic,
      institutions: holders.institutions,
    };
  }
  if (options.dryRun) {
    return {
      holders: rows.length,
      missingBefore: targets.length,
      assigned: 0,
      wouldAssign: targets.length,
      alreadyPhotographic,
      institutions: holders.institutions,
    };
  }
  const usage = await loadPortraitUsage(db);
  const now = options.now ?? new Date();
  const updates: Array<{
    updateOne: { filter: Filter<NPP>; update: { $set: { avatarUrl: string; updatedAt: Date } } };
  }> = [];
  for (const row of targets) {
    const entry = selectTerenaPhotographicPortrait(catalogue, {
      seed: String(row._id),
      gender: genderForPortrait(row.gender),
      usage,
    });
    if (!entry) continue;
    usage.set(entry.id, (usage.get(entry.id) ?? 0) + 1);
    updates.push({
      updateOne: {
        filter: {
          _id: row._id,
          countryId: "TER",
          $or: [
            { avatarUrl: { $exists: false } },
            { avatarUrl: null },
            { avatarUrl: "" },
            { avatarUrl: { $regex: "^/portraits/terena/" } },
          ],
        } as Filter<NPP>,
        update: { $set: { avatarUrl: entry.path, updatedAt: now } },
      },
    });
  }
  if (updates.length === 0) {
    return {
      holders: rows.length,
      missingBefore: targets.length,
      assigned: 0,
      wouldAssign: 0,
      alreadyPhotographic,
      institutions: holders.institutions,
    };
  }
  const result = await nppsCollection(db).bulkWrite(updates as never[]);
  return {
    holders: rows.length,
    missingBefore: targets.length,
    assigned: result.modifiedCount,
    wouldAssign: targets.length,
    alreadyPhotographic,
    institutions: holders.institutions,
  };
}

export interface TerenaSelectivePortraitPolicyResult {
  dryRun: boolean;
  qualifyingNpps: number;
  qualifyingMissing: number;
  assigned: number;
  clearedOrdinary: number;
  coverageBefore: TerenaPortraitCoverage;
  coverageAfter: TerenaPortraitCoverage;
}

/**
 * Apply the selective policy to an existing world. Qualifying officeholders and
 * explicit established opening figures receive photos when missing or
 * illustrated; other active NPCs lose photographic or illustrated paths so
 * ordinary members stay portraitless. Other avatar paths and human characters
 * are never changed.
 */
export async function applySelectiveTerenaPortraitPolicy(
  db: Db,
  options: {
    dryRun?: boolean;
    establishedNppIds?: ReadonlySet<string>;
    catalogue?: TerenaPhotographicPortraitCatalogue;
    now?: Date;
  } = {}
): Promise<TerenaSelectivePortraitPolicyResult> {
  const catalogue = options.catalogue ?? bundledTerenaPhotographicCatalogue();
  const dryRun = options.dryRun === true;
  const coverageBefore = await diagnoseTerenaPortraitCoverage(db);
  const holders = await loadTerenaLeadershipHolderIds(db);
  const qualifyingIds = new Set(holders.ids);
  if (options.establishedNppIds) {
    for (const id of options.establishedNppIds) {
      const hex = id.toLowerCase();
      if (/^[a-f0-9]{24}$/.test(hex)) qualifyingIds.add(hex);
    }
  }
  const rows = await nppsCollection(db)
    .find({ countryId: "TER", retiredAt: null })
    .project<Pick<NPP, "_id" | "avatarUrl" | "gender">>({ _id: 1, avatarUrl: 1, gender: 1 })
    .toArray();
  const usage = new Map<string, number>();
  for (const row of rows) {
    if (!qualifyingIds.has(row._id.toHexString())) continue;
    const id = avatarPortraitId(row.avatarUrl);
    if (id) usage.set(id, (usage.get(id) ?? 0) + 1);
  }
  const now = options.now ?? new Date();
  const assignments: Array<{
    updateOne: {
      filter: Filter<NPP>;
      update: { $set: { avatarUrl: string; updatedAt: Date } };
    };
  }> = [];
  const clearIds: ObjectId[] = [];
  let qualifyingNpps = 0;
  let qualifyingMissing = 0;
  for (const row of rows) {
    const id = row._id.toHexString();
    const folder = portraitFolder(row.avatarUrl);
    const qualifying = qualifyingIds.has(id);
    if (qualifying) {
      qualifyingNpps += 1;
      if (folder === "missing" || folder === "legacy") {
        qualifyingMissing += 1;
        const entry = selectTerenaPhotographicPortrait(catalogue, {
          seed: id,
          gender: genderForPortrait(row.gender),
          usage,
        });
        if (entry) {
          usage.set(entry.id, (usage.get(entry.id) ?? 0) + 1);
          assignments.push({
            updateOne: {
              filter: {
                _id: row._id,
                countryId: "TER",
                $or: [
                  { avatarUrl: { $exists: false } },
                  { avatarUrl: null },
                  { avatarUrl: "" },
                  { avatarUrl: { $regex: "^/portraits/terena/" } },
                ],
              } as Filter<NPP>,
              update: { $set: { avatarUrl: entry.path, updatedAt: now } },
            },
          });
        }
      }
      continue;
    }
    if (folder === "photographic" || folder === "legacy") clearIds.push(row._id);
  }
  let assigned = 0;
  let clearedOrdinary = 0;
  if (!dryRun) {
    if (assignments.length > 0) {
      const result = await nppsCollection(db).bulkWrite(assignments as never[]);
      assigned = result.modifiedCount;
    }
    if (clearIds.length > 0) {
      const result = await nppsCollection(db).updateMany(
        {
          _id: { $in: clearIds },
          countryId: "TER",
          avatarUrl: { $regex: "^(/portraits/terena-photo/|/portraits/terena/)" },
        } as Filter<NPP>,
        { $unset: { avatarUrl: "" }, $set: { updatedAt: now } }
      );
      clearedOrdinary = result.modifiedCount;
    }
  } else {
    assigned = 0;
    clearedOrdinary = clearIds.length;
  }
  return {
    dryRun,
    qualifyingNpps,
    qualifyingMissing,
    assigned,
    clearedOrdinary,
    coverageBefore,
    coverageAfter: dryRun ? coverageBefore : await diagnoseTerenaPortraitCoverage(db),
  };
}
