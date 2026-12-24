/**
 * Pure catalogue and deterministic selection rules for Terena photographic
 * portraits. Entries are licensed photographs of public figures used as
 * illustrative likenesses, with recorded licence and attribution.
 */
export const TERENA_PHOTO_LICENCES = [
  "CC0-1.0",
  "public-domain",
  "CC-BY-4.0",
  "CC-BY-3.0",
  "CC-BY-2.5",
  "CC-BY-2.0",
  "CC-BY-SA-4.0",
  "CC-BY-SA-3.0",
  "CC-BY-SA-2.0",
  "licensed-commercial",
] as const;

export type TerenaPortraitLicence = (typeof TERENA_PHOTO_LICENCES)[number];
export type TerenaPortraitGender = "female" | "male" | "other" | "unknown";
export type TerenaPortraitAgeBand = "young" | "adult" | "senior";

export const TERENA_PHOTO_MIN_WIDTH = 320;
export const TERENA_PHOTO_MAX_WIDTH = 800;
export const TERENA_PHOTO_MIN_HEIGHT = 400;
export const TERENA_PHOTO_MAX_HEIGHT = 1000;
export const TERENA_PHOTO_TARGET_MIN_BYTES = 15 * 1024;
export const TERENA_PHOTO_TARGET_MAX_BYTES = 40 * 1024;
export const TERENA_PHOTO_MAX_BYTES = 120 * 1024;

export interface TerenaPhotographicPortraitEntry {
  id: string;
  /** Permanent source identity for this photograph; IDs never move between sources. */
  sourceId: string;
  path: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
  gender: TerenaPortraitGender;
  ageBand: TerenaPortraitAgeBand;
  licence: TerenaPortraitLicence;
  licenceUrl?: string;
  creator: string;
  sourceUrl?: string;
  provenance: "licensed-photo" | "public-domain-archive";
  subjectRelease: boolean;
  realPoliticianLikeness: boolean;
  subjectName?: string;
  attribution?: string;
  approved: boolean;
  approvedBy?: string;
  approvedAt?: string;
  subjectId?: string;
  tags?: string[];
}

export interface TerenaPhotographicPortraitCatalogue {
  version: string;
  status: "empty" | "provisional" | "approved";
  licensingPolicy: string;
  illustrativeLikenessNotice?: string;
  entries: TerenaPhotographicPortraitEntry[];
}

const ENTRY_ID = /^TER-P-\d{4}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const PATH_FOR_ID = (id: string) => `/portraits/terena-photo/${id}.webp`;
const GENDERS: readonly TerenaPortraitGender[] = ["female", "male", "other", "unknown"];
const AGE_BANDS: readonly TerenaPortraitAgeBand[] = ["young", "adult", "senior"];
const REQUIRED_ATTRIBUTION_LICENCES: readonly TerenaPortraitLicence[] = [
  "CC-BY-4.0",
  "CC-BY-3.0",
  "CC-BY-2.5",
  "CC-BY-2.0",
  "CC-BY-SA-4.0",
  "CC-BY-SA-3.0",
  "CC-BY-SA-2.0",
  "licensed-commercial",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isHttpsUrl(value: unknown): value is string {
  return typeof value === "string" && /^https:\/\/\S+$/.test(value);
}

/** Problems that make one candidate catalogue entry unusable. */
export function validateTerenaPhotographicPortraitEntry(candidate: unknown): string[] {
  if (!isRecord(candidate)) return ["Entry must be an object."];
  const problems: string[] = [];
  const id = typeof candidate.id === "string" ? candidate.id : "";
  if (!ENTRY_ID.test(id)) problems.push("id must match TER-P-0001 style.");
  if (typeof candidate.path !== "string" || candidate.path !== PATH_FOR_ID(id)) {
    problems.push("path must be /portraits/terena-photo/<id>.webp.");
  }
  if (typeof candidate.sourceId !== "string" || candidate.sourceId.trim().length < 2) {
    problems.push("sourceId must name the permanent photograph source.");
  }
  if (typeof candidate.sha256 !== "string" || !SHA256.test(candidate.sha256)) {
    problems.push("sha256 must be 64 lowercase hex characters.");
  }
  if (
    typeof candidate.bytes !== "number" ||
    !Number.isInteger(candidate.bytes) ||
    candidate.bytes <= 0 ||
    candidate.bytes > TERENA_PHOTO_MAX_BYTES
  ) {
    problems.push(`bytes must be an integer from 1 to ${TERENA_PHOTO_MAX_BYTES}.`);
  }
  const width = typeof candidate.width === "number" ? candidate.width : 0;
  const height = typeof candidate.height === "number" ? candidate.height : 0;
  if (
    !Number.isInteger(width) ||
    width < TERENA_PHOTO_MIN_WIDTH ||
    width > TERENA_PHOTO_MAX_WIDTH ||
    !Number.isInteger(height) ||
    height < TERENA_PHOTO_MIN_HEIGHT ||
    height > TERENA_PHOTO_MAX_HEIGHT
  ) {
    problems.push("width or height is outside the allowed portrait range.");
  } else {
    const ratio = width / height;
    if (ratio < 0.68 || ratio > 0.9) problems.push("Aspect ratio must stay near four to five.");
  }
  if (!GENDERS.includes(candidate.gender as TerenaPortraitGender)) {
    problems.push("gender is not supported.");
  }
  if (!AGE_BANDS.includes(candidate.ageBand as TerenaPortraitAgeBand)) {
    problems.push("ageBand is not supported.");
  }
  if (!TERENA_PHOTO_LICENCES.includes(candidate.licence as TerenaPortraitLicence)) {
    problems.push("licence is not on the approved list.");
  }
  const provenance = candidate.provenance;
  if (provenance !== "licensed-photo" && provenance !== "public-domain-archive") {
    problems.push("provenance must name a licensed photograph or public domain archive.");
  }
  if (!TERENA_PHOTO_LICENCES.includes(candidate.licence as TerenaPortraitLicence)) {
    problems.push("This licence is not valid for a licensed photograph or archive photo.");
  }
  if (provenance === "public-domain-archive" && candidate.licence !== "public-domain") {
    problems.push("Public domain archive entries must use the public-domain licence.");
  }
  if (provenance === "licensed-photo" && candidate.licence === "public-domain") {
    problems.push("Public domain photographs must use public-domain-archive provenance.");
  }
  if (!isHttpsUrl(candidate.sourceUrl)) problems.push("sourceUrl must be an https URL.");
  if (typeof candidate.creator !== "string" || candidate.creator.trim().length < 2) {
    problems.push("creator must be named.");
  }
  if (typeof candidate.realPoliticianLikeness !== "boolean") {
    problems.push("realPoliticianLikeness must be boolean.");
  }
  if (candidate.realPoliticianLikeness === true) {
    if (candidate.subjectRelease !== false) {
      problems.push(
        "real politician likenesses must set subjectRelease false; no subject consent is claimed."
      );
    }
    if (typeof candidate.subjectName !== "string" || candidate.subjectName.trim().length < 2) {
      problems.push("real politician likenesses must name the photographed person in subjectName.");
    }
    if (typeof candidate.attribution !== "string" || candidate.attribution.trim().length < 2) {
      problems.push("real politician likenesses must record attribution.");
    }
  } else if (candidate.subjectRelease !== true) {
    problems.push("subjectRelease must confirm consent for fictional political use.");
  }
  if (typeof candidate.approved !== "boolean") problems.push("approved must be boolean.");
  if (
    candidate.approved === true &&
    (typeof candidate.approvedBy !== "string" || !candidate.approvedBy.trim())
  ) {
    problems.push("approved entries must name approvedBy.");
  }
  if (REQUIRED_ATTRIBUTION_LICENCES.includes(candidate.licence as TerenaPortraitLicence)) {
    if (!isHttpsUrl(candidate.licenceUrl)) {
      problems.push("This licence requires an https licenceUrl.");
    }
  }
  if (
    candidate.subjectName !== undefined &&
    (typeof candidate.subjectName !== "string" || !candidate.subjectName.trim())
  ) {
    problems.push("subjectName must be a non-empty string when present.");
  }
  if (
    candidate.attribution !== undefined &&
    (typeof candidate.attribution !== "string" || !candidate.attribution.trim())
  ) {
    problems.push("attribution must be a non-empty string when present.");
  }
  if (
    candidate.subjectId !== undefined &&
    (typeof candidate.subjectId !== "string" || !candidate.subjectId.trim())
  ) {
    problems.push("subjectId must be a non-empty string when present.");
  }
  if (
    candidate.tags !== undefined &&
    (!Array.isArray(candidate.tags) || candidate.tags.some((tag) => typeof tag !== "string"))
  ) {
    problems.push("tags must be a string list when present.");
  }
  return problems;
}

/** Problems across the whole catalogue, including duplicate assets and subjects. */
export function validateTerenaPhotographicPortraitCatalogue(candidate: unknown): string[] {
  if (!isRecord(candidate)) return ["Catalogue must be an object."];
  const problems: string[] = [];
  if (typeof candidate.version !== "string" || !candidate.version.trim()) {
    problems.push("Catalogue version is required.");
  }
  if (!["empty", "provisional", "approved"].includes(String(candidate.status))) {
    problems.push("Catalogue status is not supported.");
  }
  if (typeof candidate.licensingPolicy !== "string" || !candidate.licensingPolicy.trim()) {
    problems.push("licensingPolicy is required.");
  }
  if (!Array.isArray(candidate.entries)) {
    problems.push("entries must be an array.");
    return problems;
  }
  const ids = new Set<string>();
  const sourceIds = new Set<string>();
  const paths = new Set<string>();
  const hashes = new Set<string>();
  const subjects = new Set<string>();
  candidate.entries.forEach((entry, index) => {
    for (const problem of validateTerenaPhotographicPortraitEntry(entry)) {
      problems.push(`entries[${index}]: ${problem}`);
    }
    if (!isRecord(entry)) return;
    if (typeof entry.id === "string") {
      if (ids.has(entry.id)) problems.push(`Duplicate portrait id: ${entry.id}`);
      ids.add(entry.id);
    }
    if (typeof entry.sourceId === "string" && entry.sourceId.trim()) {
      if (sourceIds.has(entry.sourceId))
        problems.push(`Duplicate portrait sourceId: ${entry.sourceId}`);
      sourceIds.add(entry.sourceId);
    }
    if (typeof entry.path === "string") {
      if (paths.has(entry.path)) problems.push(`Duplicate portrait path: ${entry.path}`);
      paths.add(entry.path);
    }
    if (typeof entry.sha256 === "string") {
      if (hashes.has(entry.sha256))
        problems.push(`Duplicate portrait file digest: ${entry.sha256}`);
      hashes.add(entry.sha256);
    }
    if (typeof entry.subjectId === "string" && entry.subjectId.trim()) {
      if (entry.approved === true && subjects.has(entry.subjectId)) {
        problems.push(`Duplicate approved subjectId: ${entry.subjectId}`);
      }
      if (entry.approved === true) subjects.add(entry.subjectId);
    }
  });
  if (candidate.status === "approved" && candidate.entries.length === 0) {
    problems.push("An approved catalogue needs at least one entry.");
  }
  const hasRealLikenesses = candidate.entries.some(
    (entry) => isRecord(entry) && entry.realPoliticianLikeness === true
  );
  if (
    hasRealLikenesses &&
    (typeof candidate.illustrativeLikenessNotice !== "string" ||
      candidate.illustrativeLikenessNotice.trim().length < 20)
  ) {
    problems.push(
      "A catalogue with real politician likenesses needs an illustrativeLikenessNotice."
    );
  }
  return problems;
}

/** Entries approved for gameplay assignment. */
export function approvedTerenaPhotographicPortraits(
  catalogue: TerenaPhotographicPortraitCatalogue
): TerenaPhotographicPortraitEntry[] {
  return catalogue.entries.filter((entry) => entry.approved === true);
}

function stableHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Deterministic portrait for one stable identity. Gender narrows the pool when
 * a matching approved portrait exists. A persisted avatar path keeps the
 * original pick when the catalogue later grows.
 */
export function selectTerenaPhotographicPortrait(
  catalogue: TerenaPhotographicPortraitCatalogue,
  options: {
    seed: string;
    gender?: TerenaPortraitGender;
    usage?: Map<string, number> | Record<string, number>;
  }
): TerenaPhotographicPortraitEntry | null {
  const approved = approvedTerenaPhotographicPortraits(catalogue);
  if (approved.length === 0) return null;
  const gender = options.gender;
  const matching =
    gender && gender !== "unknown" ? approved.filter((entry) => entry.gender === gender) : approved;
  const pool = matching.length > 0 ? matching : approved;
  const usage = options.usage;
  if (usage) {
    const count = (id: string) => (usage instanceof Map ? (usage.get(id) ?? 0) : (usage[id] ?? 0));
    let lowest = Number.POSITIVE_INFINITY;
    for (const entry of pool) lowest = Math.min(lowest, count(entry.id));
    const balanced = pool.filter((entry) => count(entry.id) === lowest);
    const balancedIndex = stableHash(`${catalogue.version}\0${options.seed}`) % balanced.length;
    return balanced[balancedIndex] ?? null;
  }
  const index = stableHash(`${catalogue.version}\0${options.seed}`) % pool.length;
  return pool[index] ?? null;
}

/** Approved photographic portrait bound to a canonical subject, if one exists. */
export function terenaPhotographicPortraitForSubject(
  catalogue: TerenaPhotographicPortraitCatalogue,
  subjectId: string
): TerenaPhotographicPortraitEntry | null {
  const entry = approvedTerenaPhotographicPortraits(catalogue).find(
    (candidate) => candidate.subjectId === subjectId
  );
  return entry ?? null;
}

/** True when a stored avatar path points into the approved photographic pool. */
export function isTerenaPhotographicPortraitPath(path: string | null | undefined): boolean {
  return typeof path === "string" && /^\/portraits\/terena-photo\/TER-P-\d{4}\.webp$/.test(path);
}
