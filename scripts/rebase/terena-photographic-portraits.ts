import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { MongoClient, ObjectId } from "mongodb";
import {
  TERENA_PHOTO_MAX_BYTES,
  TERENA_PHOTO_TARGET_MAX_BYTES,
  validateTerenaPhotographicPortraitCatalogue,
  validateTerenaPhotographicPortraitEntry,
  type TerenaPhotographicPortraitCatalogue,
  type TerenaPhotographicPortraitEntry,
} from "@/lib/countries/ter/portraits/catalogue";
import {
  applySelectiveTerenaPortraitPolicy,
  assignMissingTerenaPortraits,
  assignTerenaPhotographicPortraits,
  bundledTerenaPhotographicCatalogue,
  diagnoseTerenaPortraitCoverage,
  reconcileTerenaLeadershipPortraits,
  repairTerenaPortraits,
  replaceTerenaPortrait,
} from "@/lib/countries/ter/portraits/service";
import { qualifiesOpeningFigureForPortrait } from "@/lib/countries/ter/portraits/policy";
import { loadTerenaStartingPopulation } from "@/lib/countries/ter/startingPopulation";
import { terenaOpeningId } from "@/lib/countries/ter/openingIds";

const ROOT = process.cwd();
const CATALOGUE_PATH = path.join(
  ROOT,
  "src/lib/countries/ter/data/photographicPortraitCatalogue.json"
);
const ASSET_ROOT = path.join(ROOT, "public/portraits/terena-photo");

const args = new Map(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith("--"))
    .map((arg) => {
      const [key, ...value] = arg.replace(/^--/, "").split("=");
      return [key, value.join("=") || "true"] as const;
    })
);
const command = process.argv[2]?.startsWith("--") ? "validate" : (process.argv[2] ?? "validate");

function readCatalogueFile(): TerenaPhotographicPortraitCatalogue {
  return JSON.parse(readFileSync(CATALOGUE_PATH, "utf8")) as TerenaPhotographicPortraitCatalogue;
}

function writeCatalogue(catalogue: TerenaPhotographicPortraitCatalogue): void {
  writeFileSync(CATALOGUE_PATH, `${JSON.stringify(catalogue, null, 2)}\n`, "utf8");
}

/** Remove temp files and unreferenced portrait assets left by an interrupted import. */
function cleanupImportLeftovers(_catalogue: TerenaPhotographicPortraitCatalogue): void {
  let removed = 0;
  for (const dir of [ASSET_ROOT, path.dirname(CATALOGUE_PATH)]) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      if (/\.tmp-\d+$/.test(name)) {
        rmSync(path.join(dir, name), { force: true });
        removed += 1;
      }
    }
  }
  if (removed > 0) console.log(`Cleaned ${removed} leftover import file(s).`);
}

function fileSha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

async function validateCatalogueOnDisk(): Promise<void> {
  const catalogue = readCatalogueFile();
  const problems = validateTerenaPhotographicPortraitCatalogue(catalogue);
  if (problems.length > 0) throw new Error(`Invalid catalogue:\n- ${problems.join("\n- ")}`);
  for (const entry of catalogue.entries) {
    const assetPath = path.join(ROOT, "public", entry.path.replace(/^\//, ""));
    if (!existsSync(assetPath)) throw new Error(`Missing asset for ${entry.id}: ${entry.path}`);
    const buffer = readFileSync(assetPath);
    if (buffer.length !== entry.bytes) throw new Error(`Byte size mismatch for ${entry.id}`);
    if (fileSha256(buffer) !== entry.sha256) throw new Error(`SHA-256 mismatch for ${entry.id}`);
    const meta = await sharp(buffer).metadata();
    if (meta.format !== "webp" || meta.width !== entry.width || meta.height !== entry.height) {
      throw new Error(`Image metadata mismatch for ${entry.id}`);
    }
  }
  console.log(
    `Validated ${catalogue.entries.length} photographic portrait entries (${catalogue.status}).`
  );
}

interface ImportManifestRow {
  id: string;
  sourceId: string;
  sourceFile: string;
  gender: TerenaPhotographicPortraitEntry["gender"];
  ageBand: TerenaPhotographicPortraitEntry["ageBand"];
  licence: TerenaPhotographicPortraitEntry["licence"];
  licenceUrl?: string;
  creator: string;
  sourceUrl?: string;
  provenance: TerenaPhotographicPortraitEntry["provenance"];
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

async function importPortraits(): Promise<void> {
  const manifestPath = args.get("manifest");
  const sourceDir = args.get("source-dir");
  if (!manifestPath || !sourceDir) {
    throw new Error("import needs --manifest=<file> and --source-dir=<folder>.");
  }
  const raw = JSON.parse(readFileSync(path.resolve(manifestPath), "utf8")) as unknown;
  const rows = (
    Array.isArray(raw) ? raw : (raw as { entries?: unknown }).entries
  ) as ImportManifestRow[];
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("Import manifest has no entries.");
  const catalogue = readCatalogueFile();
  cleanupImportLeftovers(catalogue);
  if (!Array.isArray(catalogue.entries)) throw new Error("Catalogue entries are missing.");
  const replace = args.get("replace") === "true";
  const added: TerenaPhotographicPortraitEntry[] = [];
  const prepared: Array<{
    id: string;
    output: Buffer;
    finalPath: string;
    existingIndex: number;
  }> = [];
  const seenIds = new Set<string>();
  const manifestIds = new Set(rows.map((row) => String(row?.id ?? "")));
  const seenSourceIds = new Set(
    catalogue.entries.filter((entry) => !manifestIds.has(entry.id)).map((entry) => entry.sourceId)
  );

  // Prepare and validate every entry before touching the asset folder.
  for (const row of rows) {
    if (!row || typeof row !== "object") throw new Error("Manifest row is not an object.");
    const id = String(row.id ?? "");
    const sourceId = String(row.sourceId ?? "").trim();
    if (!sourceId) throw new Error(`Manifest row ${id || "(no id)"} needs a stable sourceId.`);
    if (seenIds.has(id)) throw new Error(`Manifest has duplicate portrait id ${id}.`);
    seenIds.add(id);
    const targetPath = `/portraits/terena-photo/${id}.webp`;
    const existingIndex = catalogue.entries.findIndex((entry) => entry.id === id);
    if (existingIndex >= 0 && !replace) {
      throw new Error(`Portrait ${id} already exists. Pass --replace to update it.`);
    }
    if (existingIndex >= 0 && catalogue.entries[existingIndex]!.sourceId !== sourceId) {
      throw new Error(`Portrait ${id} is bound to another sourceId; allocate a new id instead.`);
    }
    if (seenSourceIds.has(sourceId)) {
      throw new Error(`Source ${sourceId} already has a portrait id; existing ids never move.`);
    }
    seenSourceIds.add(sourceId);
    const source = path.join(path.resolve(sourceDir), path.basename(String(row.sourceFile ?? "")));
    if (!existsSync(source)) throw new Error(`Missing source image for ${id}: ${source}`);
    const output = await optimizePortrait(source, id);
    const meta = await sharp(output).metadata();
    const entry: TerenaPhotographicPortraitEntry = {
      id,
      sourceId,
      path: targetPath,
      sha256: fileSha256(output),
      bytes: output.length,
      width: meta.width ?? 0,
      height: meta.height ?? 0,
      gender: row.gender,
      ageBand: row.ageBand,
      licence: row.licence,
      ...(row.licenceUrl ? { licenceUrl: row.licenceUrl } : {}),
      creator: row.creator,
      ...(row.sourceUrl ? { sourceUrl: row.sourceUrl } : {}),
      provenance: row.provenance,
      subjectRelease: row.subjectRelease,
      realPoliticianLikeness: row.realPoliticianLikeness,
      ...(row.subjectName ? { subjectName: row.subjectName } : {}),
      ...(row.attribution ? { attribution: row.attribution } : {}),
      approved: row.approved,
      ...(row.approvedBy ? { approvedBy: row.approvedBy } : {}),
      ...(row.approvedAt ? { approvedAt: row.approvedAt } : {}),
      ...(row.subjectId ? { subjectId: row.subjectId } : {}),
      ...(row.tags ? { tags: row.tags } : {}),
    };
    const problems = validateTerenaPhotographicPortraitEntry(entry);
    if (problems.length > 0) throw new Error(`Invalid entry ${id}:\n- ${problems.join("\n- ")}`);
    if (existingIndex >= 0) catalogue.entries[existingIndex] = entry;
    else catalogue.entries.push(entry);
    prepared.push({
      id,
      output,
      finalPath: path.join(ASSET_ROOT, `${id}.webp`),
      existingIndex,
    });
    added.push(entry);
  }
  catalogue.entries.sort((a, b) => a.id.localeCompare(b.id));
  catalogue.status = catalogue.entries.every((entry) => entry.approved)
    ? "approved"
    : "provisional";
  catalogue.version =
    args.get("version") ?? `${new Date().toISOString().slice(0, 10)}-${catalogue.entries.length}`;
  const problems = validateTerenaPhotographicPortraitCatalogue(catalogue);
  if (problems.length > 0)
    throw new Error(`Catalogue invalid after import:\n- ${problems.join("\n- ")}`);

  mkdirSync(ASSET_ROOT, { recursive: true });
  const backups = new Map<string, Buffer | null>();
  const written: string[] = [];
  try {
    for (const item of prepared) {
      const tempPath = `${item.finalPath}.tmp-${process.pid}`;
      backups.set(item.finalPath, existsSync(item.finalPath) ? readFileSync(item.finalPath) : null);
      writeFileSync(tempPath, item.output);
      renameSync(tempPath, item.finalPath);
      written.push(item.finalPath);
    }
    const tempCatalogue = `${CATALOGUE_PATH}.tmp-${process.pid}`;
    writeFileSync(tempCatalogue, `${JSON.stringify(catalogue, null, 2)}\n`, "utf8");
    renameSync(tempCatalogue, CATALOGUE_PATH);
  } catch (error) {
    for (const item of prepared) {
      rmSync(`${item.finalPath}.tmp-${process.pid}`, { force: true });
    }
    rmSync(`${CATALOGUE_PATH}.tmp-${process.pid}`, { force: true });
    for (const file of written) {
      const previous = backups.get(file);
      if (previous) writeFileSync(file, previous);
      else rmSync(file, { force: true });
    }
    throw error;
  }
  console.log(
    `Imported ${added.length} portrait(s). Catalogue now has ${catalogue.entries.length}.`
  );
}

async function optimizePortrait(source: string, id: string): Promise<Buffer> {
  let last: Buffer | null = null;
  for (const quality of [92, 88, 84, 80, 74, 68, 62, 56, 50, 44, 38, 32, 26, 20, 14]) {
    const output = await sharp(source)
      .rotate()
      .resize(480, 600, { fit: "cover", position: "attention" })
      .webp({ quality, effort: 6 })
      .toBuffer();
    last = output;
    if (output.length >= 15 * 1024 && output.length <= TERENA_PHOTO_TARGET_MAX_BYTES) {
      return output;
    }
    if (output.length <= TERENA_PHOTO_TARGET_MAX_BYTES) return output;
  }
  if (last && last.length <= TERENA_PHOTO_MAX_BYTES) {
    console.warn(
      `Portrait ${id} is ${last.length} bytes, above the 40 KB target but within the hard limit.`
    );
    return last;
  }
  throw new Error(`Optimized image for ${id} exceeds ${TERENA_PHOTO_TARGET_MAX_BYTES} bytes.`);
}

async function withDatabase<T>(work: (db: import("mongodb").Db) => Promise<T>): Promise<T> {
  const database = args.get("database");
  if (!database || !/^lorsain-2-dev-terena-[a-z0-9-]+$/.test(database)) {
    throw new Error("Use --database=lorsain-2-dev-terena-<suffix> for a local disposable world.");
  }
  const base = args.get("mongo-base") ?? "mongodb://127.0.0.1:27018";
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) {
    throw new Error("Portrait maintenance only connects to local MongoDB.");
  }
  const client = new MongoClient(`${base}/?replicaSet=rs0`, { serverSelectionTimeoutMS: 6000 });
  try {
    await client.connect();
    const hello = await client.db("admin").command({ hello: 1 });
    if (hello.setName !== "rs0" || hello.isWritablePrimary !== true) {
      throw new Error("Portrait maintenance requires the local writable rs0 primary.");
    }
    return await work(client.db(database));
  } finally {
    await client.close();
  }
}

async function openingQualifyingIds(): Promise<Set<string>> {
  const plan = await loadTerenaStartingPopulation();
  return new Set(
    plan.people
      .filter((person) => qualifiesOpeningFigureForPortrait(person))
      .map((person) => terenaOpeningId("npp", person.id).toHexString())
  );
}

async function main(): Promise<void> {
  switch (command) {
    case "validate":
      await validateCatalogueOnDisk();
      break;
    case "import":
      await importPortraits();
      break;
    case "diagnose":
      await withDatabase(async (db) => {
        console.log(JSON.stringify(await diagnoseTerenaPortraitCoverage(db), null, 2));
      });
      break;
    case "assign":
      await withDatabase(async (db) => {
        const qualifyingOnly = args.get("include-ordinary") !== "true";
        const result = await assignMissingTerenaPortraits(db, {
          dryRun: args.get("apply") !== "true",
          qualifyingOnly,
          ...(qualifyingOnly ? { extraQualifyingIds: await openingQualifyingIds() } : {}),
          catalogue: bundledTerenaPhotographicCatalogue(),
        });
        console.log(JSON.stringify(result, null, 2));
      });
      break;
    case "assign-existing":
    case "migrate": {
      const modeArg = args.get("mode");
      const mode =
        modeArg === "missing" ||
        modeArg === "all-non-human" ||
        modeArg === "missing-and-illustrated"
          ? modeArg
          : "missing-and-illustrated";
      await withDatabase(async (db) => {
        const qualifyingOnly = args.get("include-ordinary") !== "true";
        const result = await assignTerenaPhotographicPortraits(db, {
          mode,
          dryRun: args.get("apply") !== "true",
          limit: args.get("limit") ? Number(args.get("limit")) : undefined,
          includeRetired: args.get("include-retired") === "true",
          qualifyingOnly,
          ...(qualifyingOnly ? { extraQualifyingIds: await openingQualifyingIds() } : {}),
          catalogue: bundledTerenaPhotographicCatalogue(),
        });
        console.log(JSON.stringify(result, null, 2));
      });
      break;
    }
    case "apply-policy":
    case "selective": {
      await withDatabase(async (db) => {
        const result = await applySelectiveTerenaPortraitPolicy(db, {
          dryRun: args.get("apply") !== "true",
          establishedNppIds: await openingQualifyingIds(),
          catalogue: bundledTerenaPhotographicCatalogue(),
        });
        console.log(JSON.stringify(result, null, 2));
      });
      break;
    }
    case "reconcile":
      await withDatabase(async (db) => {
        const dryRun = args.get("apply") !== "true";
        const result = await reconcileTerenaLeadershipPortraits(db, {
          dryRun,
          catalogue: bundledTerenaPhotographicCatalogue(),
        });
        console.log(JSON.stringify({ ...result, dryRun }, null, 2));
      });
      break;
    case "repair":
      await withDatabase(async (db) => {
        const result = await repairTerenaPortraits(db, {
          replaceIllustrated: args.get("replace-illustrated") === "true",
          includeRetired: args.get("include-retired") === "true",
          includeOrdinary: args.get("include-ordinary") === "true",
          dryRun: args.get("apply") !== "true",
          catalogue: bundledTerenaPhotographicCatalogue(),
        });
        console.log(JSON.stringify(result, null, 2));
      });
      break;
    case "replace": {
      const nppId = args.get("npp-id");
      const portraitId = args.get("portrait-id");
      if (!nppId || !ObjectId.isValid(nppId) || !portraitId) {
        throw new Error("replace needs --npp-id=<ObjectId> and --portrait-id=<TER-P-0001>.");
      }
      await withDatabase(async (db) => {
        const result = await replaceTerenaPortrait(db, {
          nppId: new ObjectId(nppId),
          portraitId,
          dryRun: args.get("apply") !== "true",
          catalogue: bundledTerenaPhotographicCatalogue(),
        });
        console.log(JSON.stringify(result, null, 2));
        if (!result.ok) process.exitCode = 1;
      });
      break;
    }
    default:
      throw new Error(
        "Unknown command. Use validate, import, diagnose, assign, assign-existing, migrate, apply-policy, reconcile, repair or replace."
      );
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
