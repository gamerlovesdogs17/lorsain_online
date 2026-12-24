/**
 * Build the Terena photographic portrait pool from the inherited AHD politician
 * image catalogue. Every candidate is checked against the Wikimedia Commons
 * API for its licence, creator and source before the local WebP is written.
 * Outputs the catalogue, local assets and a public attribution notice.
 */
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const AHD_CATALOGUE = path.join(ROOT, "src/data/npp-politician-images.json");
const TERENA_CATALOGUE = path.join(
  ROOT,
  "src/lib/countries/ter/data/photographicPortraitCatalogue.json"
);
const ASSET_ROOT = path.join(ROOT, "public/portraits/terena-photo");
const NOTICE_PATH = path.join(ASSET_ROOT, "NOTICE.txt");
const CACHE_PATH = path.join(ROOT, ".cache/terena-commons-metadata.json");
const REPORT_PATH = path.join(ROOT, ".cache/terena-real-portrait-import-report.json");

const args = new Map(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith("--"))
    .map((arg) => {
      const [key, ...value] = arg.replace(/^--/, "").split("=");
      return [key, value.join("=") || "true"];
    })
);
const LIMIT = Number(args.get("limit") ?? 340);
const DRY_RUN = args.get("dry-run") === "true";
const REFRESH = args.get("refresh") === "true";
const USER_AGENT = "LorsainPortraitImport/2.0 (local development; Wikimedia Commons licence check)";

const FAMOUS_NAME_BLOCKLIST =
  /\b(biden|trump|obama|harris|clinton|bush|sanders|pence|pelosi|mcconnell|schumer|ocasio|aoc|desantis|haley|vance|walz|newsom|macron|le pen|lepen|merkel|scholz|steinmeier|merz|habeck|weidel|johnson|starmer|sunak|truss|farage|corbyn|blair|cameron|sturgeon|salmond|trudeau|poilievre|freeland|meloni|salvini|berlusconi|schlein|draghi|mattarella|putin|medvedev|lavrov|zelensky|zelenskyy|poroshenko|erdogan|kilicdaroglu|kılıçdaroğlu|netanyahu|gantz|lapid|abbas|xi jinping|modi|gandhi|imran khan|shehbaz|zardari|bin salman|khamenei|raisi|pezeshkian|kishida|ishiba|takaichi|koizumi|abe|duda|tusk|morawiecki|nawrocki|orban|órbán|fico|georgescu|simion|lasconi|zeman|pavel|fiala|babiš|babis|attal|bardella|melenchon|mélenchon|hollande|sarkozy|chirac|mitterrand|renzi|letta|conte|sanchez|sánchez|feijoo|feijóo|abascal|rajoy|zapatero|costa|montenegro|ventura|sócrates|metsola|von der leyen|leyen|michel|janša|golob|pahor|vučić|vucic|brnabić|brnabic|dačić|dacic|nikolić|nikolic|soros|musk|zuckerberg|bezos|gates|bannon|kushner|navalny|assange|snowden|cruz|rubio|romney|warren|booker|buttigieg|whitmer|shapiro|abbott|morrison|albanese|dutton|shorten|turnbull|ardern|hipkins|luxon|ramaphosa|zuma|malema|steenhuisen|mamdani|sacco|schwarzenegger|reagan|carter|kennedy|cheney|gingrich|romney|mccain|kerry|gore|nixon|ford|carville|stone|farrakhan|jackson|sharpton|palin|bachmann|graham|lindsey|cotton|hawley|jordan|green|steve king|gaetz|mtg|greene|boebert|gosar|massie|thomas massie|rand paul|paul|cruz|hawley|rubio|scott|tim scott|rick scott|cassidy|kennedy|kennedy iii|mark kelly|kelly|sinema|manchin|tester|sherrod|brown|sherrod brown|fetterman|casey|bob casey|warnock|ossoff|raphael|kemp|perdue|loeffler|romney|lee|mike lee|mitt|utah|sanders|bernie|warren|elizabeth|markey|ed markey|pressley|ayanna|capuano|moulton|seth|trahan|clark|katherine|kennedy|joe kennedy|neal|richie|mcgovern|jim mcgovern|keating|bill keating|lynch|stephen lynch|moakley|delahunt|frank|barney frank|kennedy|patrick|ted kennedy|john kerry|gore|lieberman|blumenthal|murphy|chris murphy|larson|john larson|courtney|joe courtney|degette|diana|perlmutter|ed|neguse|joe|hickenlooper|bennet|michael|polis|jared)\b/i;

const SENIOR_ROLE_RE =
  /\b(president of|prime minister|chancellor|foreign minister|secretary of state|defence minister|defense minister|finance minister|interior minister|head of state|head of government|presidential candidate|vice president|first minister|first secretary|leader of the (party|opposition|government)|chairman of the (party|union|coalition)|chairwoman of the (party|union|coalition))\b/i;

const LICENCE_PATTERNS = [
  {
    match: /^(cc0|cc-zero|cc zero)/i,
    licence: "CC0-1.0",
    url: "https://creativecommons.org/publicdomain/zero/1.0/",
  },
  { match: /^(public domain|pd\b|publicdomain)/i, licence: "public-domain", url: null },
  {
    match: /cc[- ]by[- ]sa[- ]4/i,
    licence: "CC-BY-SA-4.0",
    url: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
  {
    match: /cc[- ]by[- ]sa[- ]3/i,
    licence: "CC-BY-SA-3.0",
    url: "https://creativecommons.org/licenses/by-sa/3.0/",
  },
  {
    match: /cc[- ]by[- ]sa[- ]2/i,
    licence: "CC-BY-SA-2.0",
    url: "https://creativecommons.org/licenses/by-sa/2.0/",
  },
  {
    match: /cc[- ]by[- ]4/i,
    licence: "CC-BY-4.0",
    url: "https://creativecommons.org/licenses/by/4.0/",
  },
  {
    match: /cc[- ]by[- ]3/i,
    licence: "CC-BY-3.0",
    url: "https://creativecommons.org/licenses/by/3.0/",
  },
  {
    match: /cc[- ]by[- ]2\.5/i,
    licence: "CC-BY-2.5",
    url: "https://creativecommons.org/licenses/by/2.5/",
  },
  {
    match: /cc[- ]by[- ]2/i,
    licence: "CC-BY-2.0",
    url: "https://creativecommons.org/licenses/by/2.0/",
  },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stableHash(value) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function decodeEntities(text) {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

function cleanWikiText(value) {
  if (typeof value !== "string") return "";
  return decodeEntities(value)
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function commonsTitleFromUrl(url) {
  const parts = new URL(url).pathname.split("/");
  const thumbIndex = parts.indexOf("thumb");
  const filePart = thumbIndex >= 0 ? parts[thumbIndex + 3] : parts[parts.length - 1];
  if (!filePart) return null;
  const decoded = decodeURIComponent(filePart);
  return decoded.startsWith("File:") ? decoded : `File:${decoded}`;
}

export function sourceIdForAhdRow(row) {
  if (!row || typeof row.id !== "string" || !row.id.trim()) {
    throw new Error("AHD row is missing its stable id.");
  }
  return `ahd:${row.id.trim()}`;
}

function existingEntryTitle(entry) {
  const parts = new URL(entry.sourceUrl).pathname.split("/");
  const file = decodeURIComponent(parts[parts.length - 1] ?? "");
  if (!file) throw new Error(`Portrait ${entry.id} has no Commons file title.`);
  return file.startsWith("File:") ? file : `File:${file}`;
}

/**
 * Preserve existing portrait IDs and bind every unlabelled entry to the unique
 * AHD row with the same Commons title. Existing entries never change id, path,
 * digest or source URL here.
 */
export function resolveExistingSourceIds(existingEntries, ahdRows) {
  const byTitle = new Map();
  for (const row of ahdRows) {
    if (!row || typeof row.id !== "string" || typeof row.url !== "string") continue;
    let title;
    try {
      title = commonsTitleFromUrl(row.url);
    } catch {
      continue;
    }
    if (!title) continue;
    if (!byTitle.has(title)) byTitle.set(title, []);
    byTitle.get(title).push(row);
  }
  const seenSourceIds = new Set();
  let repaired = 0;
  const entries = existingEntries.map((entry) => {
    if (typeof entry.id !== "string" || typeof entry.sourceUrl !== "string") {
      throw new Error("Existing catalogue entry needs id and sourceUrl.");
    }
    let sourceId = typeof entry.sourceId === "string" ? entry.sourceId.trim() : "";
    const title = existingEntryTitle(entry);
    const matches = byTitle.get(title) ?? [];
    if (!sourceId) {
      if (matches.length !== 1) {
        throw new Error(
          `Cannot bind ${entry.id} to one AHD source for ${title} (found ${matches.length}).`
        );
      }
      sourceId = sourceIdForAhdRow(matches[0]);
      repaired += 1;
    } else if (sourceId.startsWith("ahd:")) {
      const row = ahdRows.find((candidate) => candidate?.id === sourceId.slice(4));
      if (row) {
        let rowTitle = null;
        try {
          rowTitle = commonsTitleFromUrl(row.url);
        } catch {
          rowTitle = null;
        }
        if (rowTitle && rowTitle !== title) {
          throw new Error(`Portrait ${entry.id} sourceId does not match its source URL.`);
        }
      }
    }
    if (seenSourceIds.has(sourceId)) {
      throw new Error(`Duplicate portrait sourceId ${sourceId}.`);
    }
    seenSourceIds.add(sourceId);
    return { ...entry, sourceId };
  });
  return { entries, repaired };
}

/** Next id after the highest existing number; gaps and retired ids are never reused. */
export function nextPortraitNumber(existingEntries) {
  let highest = 0;
  for (const entry of existingEntries) {
    const match = /^TER-P-(\d+)$/.exec(String(entry?.id ?? ""));
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return highest + 1;
}

export function allocatePortraitId(sequence) {
  return `TER-P-${String(sequence).padStart(4, "0")}`;
}

/**
 * Allocate ids only to successful new downloads, in deterministic source order.
 * Failed downloads and reordered inputs never consume or move ids.
 */
export function assignNewPortraitIds(successfulItems, startNumber) {
  let sequence = startNumber;
  return successfulItems.map((item) => ({ ...item, id: allocatePortraitId(sequence++) }));
}

/**
 * Commit new assets, the notice and the catalogue with existing files kept
 * until the catalogue rename succeeds. Only new ids are written.
 */
export function commitPortraitUpdate(options) {
  const { assetRoot, cataloguePath, noticePath, newEntries, catalogue, notice, pid } = options;
  const tempSuffix = `.tmp-${pid}`;
  mkdirSync(assetRoot, { recursive: true });
  const writtenAssets = [];
  const tempFiles = [];
  const previousNotice = existsSync(noticePath) ? readFileSync(noticePath, "utf8") : null;
  try {
    for (const item of newEntries) {
      const finalPath = path.join(assetRoot, `${item.entry.id}.webp`);
      const tempPath = `${finalPath}${tempSuffix}`;
      tempFiles.push(tempPath);
      writeFileSync(tempPath, item.output);
      renameSync(tempPath, finalPath);
      writtenAssets.push(finalPath);
    }
    const tempNotice = `${noticePath}${tempSuffix}`;
    tempFiles.push(tempNotice);
    writeFileSync(tempNotice, notice, "utf8");
    renameSync(tempNotice, noticePath);
    const tempCatalogue = `${cataloguePath}${tempSuffix}`;
    tempFiles.push(tempCatalogue);
    writeFileSync(tempCatalogue, `${JSON.stringify(catalogue, null, 2)}\n`, "utf8");
    renameSync(tempCatalogue, cataloguePath);
  } catch (error) {
    for (const temp of tempFiles) rmSync(temp, { force: true });
    for (const file of writtenAssets) rmSync(file, { force: true });
    if (previousNotice !== null) writeFileSync(noticePath, previousNotice, "utf8");
    throw error;
  }
  return { writtenAssets };
}

function normaliseLicence(shortName, licenceCode, licenceUrl) {
  const probe = `${shortName ?? ""} ${licenceCode ?? ""}`.trim();
  for (const pattern of LICENCE_PATTERNS) {
    if (pattern.match.test(probe)) {
      let url = pattern.url;
      if (
        pattern.licence !== "public-domain" &&
        typeof licenceUrl === "string" &&
        /^https:\/\/(creativecommons\.org|creativecommons\.org\/)/.test(licenceUrl) &&
        licenceUrl.startsWith("https://creativecommons.org/")
      ) {
        if (
          licenceUrl.includes(pattern.licence.toLowerCase().replace("-", "/")) ||
          pattern.licence === "CC0-1.0"
        ) {
          url = licenceUrl;
        }
      }
      return { licence: pattern.licence, licenceUrl: url };
    }
  }
  return null;
}

async function queryCommonsBatch(titles) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    prop: "imageinfo",
    iiprop: "extmetadata|url",
    iiurlwidth: "480",
    titles: titles.join("|"),
  });
  let data = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    if (response.ok) {
      data = await response.json();
      break;
    }
    if (response.status === 429 && attempt < 4) {
      await sleep(4000 * (attempt + 1));
      continue;
    }
    throw new Error(`Commons API returned ${response.status}`);
  }
  if (!data) throw new Error("Commons API retries exhausted");
  const alias = new Map();
  for (const row of data.query?.normalized ?? []) alias.set(row.from, row.to);
  for (const row of data.query?.redirects ?? []) alias.set(row.from, row.to);
  const resolve = (title) => {
    let current = title;
    for (let step = 0; step < 4; step += 1) {
      const next = alias.get(current);
      if (!next) break;
      current = next;
    }
    return current;
  };
  const pages = new Map();
  for (const page of data.query?.pages ?? []) pages.set(page.title, page);
  const result = new Map();
  for (const title of titles) {
    const page = pages.get(resolve(title));
    if (!page) {
      result.set(title, { ok: false, reason: "missing page" });
      continue;
    }
    const info = page.imageinfo?.[0];
    if (!info) {
      result.set(title, { ok: false, reason: "missing image info" });
      continue;
    }
    const ext = info.extmetadata ?? {};
    const field = (key) => cleanWikiText(ext[key]?.value ?? "");
    const licenceShort = field("LicenseShortName");
    const licenceCode = field("License");
    const licenceUrl = field("LicenseUrl");
    const restrictions = field("Restrictions");
    const artist = field("Artist");
    const credit = field("Credit");
    const description = field("ImageDescription");
    const licence = normaliseLicence(licenceShort, licenceCode, licenceUrl);
    const thumbUrl = typeof info.thumburl === "string" ? info.thumburl : null;
    const sourceUrl = typeof info.descriptionurl === "string" ? info.descriptionurl : null;
    result.set(title, {
      ok: true,
      licenceShort,
      licenceCode,
      licenceUrl,
      restrictions,
      artist,
      credit,
      description,
      licence,
      thumbUrl,
      sourceUrl,
    });
  }
  return result;
}

async function loadMetadata(titles) {
  let cache = {};
  if (!REFRESH && existsSync(CACHE_PATH)) {
    try {
      cache = JSON.parse(readFileSync(CACHE_PATH, "utf8"));
    } catch {
      cache = {};
    }
  }
  const missing = titles.filter((title) => !(title in cache));
  for (let index = 0; index < missing.length; index += 25) {
    const batch = missing.slice(index, index + 25);
    const result = await queryCommonsBatch(batch);
    for (const [title, value] of result) cache[title] = value;
    if (index + 25 < missing.length) await sleep(500);
  }
  mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
  writeFileSync(CACHE_PATH, JSON.stringify(cache));
  return cache;
}

async function fetchBuffer(url) {
  let lastError = "";
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "image/*" },
      });
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      lastError = `HTTP ${response.status}`;
      if (response.status === 429 || response.status >= 500) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      throw new Error(`Image download returned ${response.status}`);
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      await sleep(1200 * (attempt + 1));
    }
  }
  throw new Error(`Image download retries exhausted (${lastError})`);
}

async function processImage(buffer, id) {
  let fallback = null;
  for (const quality of [88, 82, 76, 70, 64, 58, 52, 46, 40, 34, 28, 22, 16, 10]) {
    const output = await sharp(buffer)
      .rotate()
      .resize(480, 600, { fit: "cover", position: "attention" })
      .webp({ quality, effort: 6 })
      .toBuffer();
    fallback = output;
    if (output.length <= 40 * 1024) {
      return { output, meta: await sharp(output).metadata() };
    }
  }
  if (fallback && fallback.length <= 120 * 1024) {
    console.warn(`Portrait ${id} is ${fallback.length} bytes, above the 40 KB target.`);
    return { output: fallback, meta: await sharp(fallback).metadata() };
  }
  return null;
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => run()));
  return results;
}

export async function main() {
  const ahd = JSON.parse(readFileSync(AHD_CATALOGUE, "utf8"));
  const existingCatalogue = existsSync(TERENA_CATALOGUE)
    ? JSON.parse(readFileSync(TERENA_CATALOGUE, "utf8"))
    : {
        version: "empty",
        status: "empty",
        licensingPolicy: "docs/rebase/TERENA_PHOTOGRAPHIC_PORTRAITS.md",
        entries: [],
      };
  const resolvedExisting = resolveExistingSourceIds(existingCatalogue.entries ?? [], ahd);
  const existingEntries = resolvedExisting.entries;
  const existingSourceIds = new Set(existingEntries.map((entry) => entry.sourceId));
  const nextNumber = nextPortraitNumber(existingEntries);
  const report = {
    startedAt: new Date().toISOString(),
    scanned: 0,
    skippedBlocklist: 0,
    existingPreserved: existingEntries.length,
    existingSourceIdsBound: resolvedExisting.repaired,
    nextIdStart: allocatePortraitId(nextNumber),
    rejected: {},
    accepted: 0,
    newAccepted: 0,
    licences: {},
    assetsBytes: 0,
  };
  const maxNew = Math.max(0, LIMIT - existingEntries.length);
  const candidates = [];
  const titleCounts = new Map();
  for (const row of ahd) {
    if (!row || typeof row.id !== "string" || typeof row.url !== "string") continue;
    let title;
    try {
      title = commonsTitleFromUrl(row.url);
    } catch {
      title = null;
    }
    if (title) titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
  }
  for (const row of ahd) {
    if (!row || typeof row.id !== "string" || typeof row.url !== "string") continue;
    if (existingSourceIds.has(sourceIdForAhdRow(row))) continue;
    if (FAMOUS_NAME_BLOCKLIST.test(row.name ?? "") || FAMOUS_NAME_BLOCKLIST.test(row.id)) {
      report.skippedBlocklist += 1;
      continue;
    }
    let title;
    try {
      title = commonsTitleFromUrl(row.url);
    } catch {
      title = null;
    }
    if (!title || titleCounts.get(title) !== 1) continue;
    candidates.push({ row, title });
  }
  candidates.sort((a, b) => a.row.id.localeCompare(b.row.id) || a.title.localeCompare(b.title));

  const acceptedRows = [];
  const rejected = {};
  const reject = (reason) => {
    rejected[reason] = (rejected[reason] ?? 0) + 1;
  };
  const BATCH = 25;
  for (let index = 0; index < candidates.length && acceptedRows.length < maxNew; index += BATCH) {
    const slice = candidates.slice(index, index + BATCH);
    const metadata = await loadMetadata(slice.map((item) => item.title));
    for (const item of slice) {
      if (acceptedRows.length >= maxNew) break;
      report.scanned += 1;
      const meta = metadata[item.title];
      if (!meta?.ok) {
        reject(meta?.reason ?? "metadata missing");
        continue;
      }
      if (!meta.licence) {
        reject(`licence: ${meta.licenceShort || "unknown"}`);
        continue;
      }
      if (meta.restrictions) {
        reject("restrictions present");
        continue;
      }
      if (SENIOR_ROLE_RE.test(meta.description)) {
        reject("senior executive/leader role");
        continue;
      }
      const creator = (meta.artist || meta.credit || "").trim();
      if (creator.length < 2) {
        reject("missing creator");
        continue;
      }
      if (!meta.sourceUrl || !/^https:\/\//.test(meta.sourceUrl)) {
        reject("missing source url");
        continue;
      }
      if (!meta.thumbUrl || !/^https:\/\//.test(meta.thumbUrl)) {
        reject("missing thumbnail url");
        continue;
      }
      if (
        (meta.licence.licence.startsWith("CC-BY") || meta.licence.licence === "CC-BY-SA-4.0") &&
        !meta.licence.licenceUrl
      ) {
        reject("missing licence url");
        continue;
      }
      acceptedRows.push({ ...item, meta, creator });
      report.licences[meta.licence.licence] = (report.licences[meta.licence.licence] ?? 0) + 1;
    }
    if (index + BATCH < candidates.length && acceptedRows.length < maxNew) await sleep(400);
  }
  acceptedRows.sort((a, b) => a.row.id.localeCompare(b.row.id));
  report.rejected = rejected;

  const built = await mapWithConcurrency(acceptedRows, 3, async (item) => {
    try {
      const source = await fetchBuffer(item.meta.thumbUrl);
      const processed = await processImage(source, item.row.id);
      if (!processed) return { ok: false, item, reason: "image too large after compression" };
      return {
        ok: true,
        item,
        output: processed.output,
        width: processed.meta.width ?? 0,
        height: processed.meta.height ?? 0,
      };
    } catch (error) {
      return {
        ok: false,
        item,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  });

  const successful = built.filter((row) => row.ok);
  const failures = built
    .filter((row) => !row.ok)
    .map((row) => ({ sourceId: sourceIdForAhdRow(row.item.row), reason: row.reason }));
  const allocated = assignNewPortraitIds(successful, nextNumber);
  const newItems = allocated.map(({ item, id, output, width, height }) => ({
    output,
    entry: {
      id,
      sourceId: sourceIdForAhdRow(item.row),
      path: `/portraits/terena-photo/${id}.webp`,
      sha256: createHash("sha256").update(output).digest("hex"),
      bytes: output.length,
      width,
      height,
      gender:
        item.row.gender === "female"
          ? "female"
          : item.row.gender === "male"
            ? "male"
            : item.row.gender === "other"
              ? "other"
              : "unknown",
      ageBand: "adult",
      licence: item.meta.licence.licence,
      ...(item.meta.licence.licenceUrl ? { licenceUrl: item.meta.licence.licenceUrl } : {}),
      creator: item.creator,
      sourceUrl: item.meta.sourceUrl,
      provenance:
        item.meta.licence.licence === "public-domain" ? "public-domain-archive" : "licensed-photo",
      subjectRelease: false,
      realPoliticianLikeness: true,
      subjectName: item.row.name,
      attribution: `${item.creator} / ${item.meta.licenceShort || item.meta.licence.licence} / Wikimedia Commons`,
      approved: true,
      approvedBy: "closed-alpha development brief (Wikimedia Commons licence verification)",
      approvedAt: "2026-12-24",
      tags: ["real-photo", "wikimedia-commons", `country:${item.row.country}`],
    },
  }));
  const entries = [...existingEntries, ...newItems.map((item) => item.entry)].sort((a, b) =>
    a.id.localeCompare(b.id)
  );
  if (new Set(entries.map((entry) => entry.sourceId)).size !== entries.length) {
    throw new Error("Catalogue would contain duplicate source identities; refusing to write.");
  }
  const catalogue = {
    version:
      newItems.length > 0 || existingCatalogue.status !== "approved"
        ? `2026-12-24-real-photos-${entries.length}`
        : existingCatalogue.version,
    status: entries.every((entry) => entry.approved) ? "approved" : "provisional",
    licensingPolicy:
      existingCatalogue.licensingPolicy ?? "docs/rebase/TERENA_PHOTOGRAPHIC_PORTRAITS.md",
    illustrativeLikenessNotice:
      existingCatalogue.illustrativeLikenessNotice ??
      "The photographs show real politicians and public officials as illustrative likenesses for fictional Terena characters. The people pictured do not hold Terena office, do not endorse any Terena policy or candidate and are not associated with the game. Licence and attribution details are recorded for each portrait and at /portraits/terena-photo/NOTICE.txt.",
    entries,
  };

  const licenceCounts = {};
  for (const entry of entries)
    licenceCounts[entry.licence] = (licenceCounts[entry.licence] ?? 0) + 1;
  const newLicenceCounts = {};
  for (const item of newItems)
    newLicenceCounts[item.entry.licence] = (newLicenceCounts[item.entry.licence] ?? 0) + 1;
  report.accepted = entries.length;
  report.newAccepted = newItems.length;
  report.newIds = newItems.map((item) => item.entry.id);
  report.licences = newItems.length > 0 ? newLicenceCounts : licenceCounts;
  report.downloadFailures = failures;
  report.assetsBytes = entries.reduce((sum, entry) => sum + entry.bytes, 0);
  report.finishedAt = new Date().toISOString();
  if (DRY_RUN) {
    report.dryRun = true;
    report.wouldWrite = newItems.length > 0;
    mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (newItems.length === 0) {
    report.unchanged = true;
    mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
    console.log(
      `No new portraits; preserved ${entries.length} existing ids and assets. (${Object.entries(
        licenceCounts
      )
        .map(([licence, count]) => `${licence}: ${count}`)
        .join(", ")}).`
    );
    return;
  }

  const noticeLines = [
    "Terena photographic portraits: notice and attribution",
    "",
    catalogue.illustrativeLikenessNotice,
    "",
    "Every photograph below was downloaded from Wikimedia Commons after its file page reported a reusable licence and no usage restrictions. Photos are cropped, resized to 480 x 600 and converted to WebP for this project.",
    "",
    "id | subject | attribution | licence | source",
    ...entries.map(
      (entry) =>
        `${entry.id} | ${entry.subjectName ?? ""} | ${entry.attribution ?? ""} | ${entry.licence} | ${entry.sourceUrl}`
    ),
    "",
  ];
  commitPortraitUpdate({
    assetRoot: ASSET_ROOT,
    cataloguePath: TERENA_CATALOGUE,
    noticePath: NOTICE_PATH,
    newEntries: newItems,
    catalogue,
    notice: noticeLines.join("\n"),
    pid: process.pid,
  });
  mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    `Added ${newItems.length} real photographic portraits (${Object.entries(newLicenceCounts)
      .map(([licence, count]) => `${licence}: ${count}`)
      .join(
        ", "
      )}); preserved ${existingEntries.length} existing ids. Assets ${(report.assetsBytes / 1024).toFixed(1)} KiB.`
  );
  if (failures.length > 0) console.log(`Download/processing failures: ${failures.length}.`);
}

const isDirectRun =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
