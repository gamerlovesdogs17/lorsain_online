#!/usr/bin/env node
/**
 * Safe measured compression for runtime raster assets under public/.
 *
 * Usage:
 *   node scripts/rebase/optimize-runtime-assets.mjs            # dry run + report
 *   node scripts/rebase/optimize-runtime-assets.mjs --apply    # write smaller files
 *   node scripts/rebase/optimize-runtime-assets.mjs --threshold=150000 --apply
 *
 * Originals are backed up once under .cache/asset-backup-stage8/ before any
 * overwrite. Files stay at the same path and format so references do not break.
 * Only files whose recompressed output is at least 5% smaller are replaced.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const thresholdArg = args.find((value) => value.startsWith("--threshold="));
const threshold = thresholdArg ? Number(thresholdArg.split("=")[1]) : 140_000;
const reportPath = ".cache/asset-optimization-stage8.json";
const backupRoot = path.join(".cache", "asset-backup-stage8");
const raster = new Set([".png", ".jpg", ".jpeg", ".webp"]);

function walk(dir, rows = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, rows);
    else if (raster.has(path.extname(entry.name).toLowerCase())) rows.push(full);
  }
  return rows;
}

function targetBytes(rel) {
  const p = rel.replace(/\\/g, "/");
  if (
    p.startsWith("public/static/heroes/") ||
    p.startsWith("public/heroes/") ||
    p.startsWith("public/static/actions/") ||
    /hero/i.test(p)
  ) {
    return 300_000;
  }
  return 150_000;
}

async function encode(file, rel, before) {
  const ext = path.extname(file).toLowerCase();
  const input = fs.readFileSync(file);
  const meta = await sharp(input).metadata();
  const target = targetBytes(rel);
  let best = null;

  const consider = async (pipeline) => {
    const buffer = await pipeline.toBuffer();
    if (buffer.length < before && (!best || buffer.length < best.length)) {
      best = buffer;
    }
  };

  if (ext === ".png") {
    // Screenshots and UI artwork: keep paths and PNG format, quantize where it
    // materially reduces bytes, and strip ancillary metadata.
    for (const quality of [92, 84, 74]) {
      await consider(
        sharp(input).rotate().png({
          compressionLevel: 9,
          effort: 10,
          palette: true,
          quality,
          colours: 256,
        })
      );
      if (best && best.length <= target) break;
    }
    if (best && best.length > target && meta.width > 960) {
      for (const width of [1280, 1120, 1024, 960]) {
        if (meta.width <= width) continue;
        for (const quality of [86, 78, 70]) {
          await consider(
            sharp(input)
              .rotate()
              .resize({ width, withoutEnlargement: true })
              .png({ compressionLevel: 9, effort: 10, palette: true, quality, colours: 256 })
          );
          if (best && best.length <= target) break;
        }
        if (best && best.length <= target) break;
      }
    }
  } else if (ext === ".jpg" || ext === ".jpeg") {
    for (const quality of [80, 74, 68, 62, 56]) {
      await consider(sharp(input).rotate().jpeg({ quality, mozjpeg: true, progressive: true }));
      if (best && best.length <= target) break;
    }
  } else if (ext === ".webp") {
    const maxWidth = ext === ".webp" && meta.width > 1920 ? 1920 : undefined;
    for (const quality of [78, 74, 70, 66, 62]) {
      await consider(
        sharp(input)
          .rotate()
          .resize({ width: maxWidth, withoutEnlargement: true })
          .webp({ quality, effort: 6, smartSubsample: true })
      );
      if (best && best.length <= target) break;
    }
  }

  if (!best || best.length > before * 0.95) return null;
  const outMeta = await sharp(best).metadata();
  return {
    file: rel,
    format: outMeta.format,
    before,
    after: best.length,
    saved: before - best.length,
    widthBefore: meta.width,
    heightBefore: meta.height,
    widthAfter: outMeta.width,
    heightAfter: outMeta.height,
    buffer: best,
  };
}

async function main() {
  const files = walk("public")
    .filter((file) => fs.statSync(file).size >= threshold)
    .sort((a, b) => fs.statSync(b).size - fs.statSync(a).size);

  const results = [];
  const skipped = [];
  for (const file of files) {
    const rel = file.replace(/\\/g, "/");
    const before = fs.statSync(file).size;
    if (before <= targetBytes(rel)) {
      skipped.push({ file: rel, before, reason: "already within target" });
      continue;
    }
    try {
      const result = await encode(file, rel, before);
      if (!result) {
        skipped.push({ file: rel, before, reason: "not materially smaller" });
        continue;
      }
      const { buffer, ...row } = result;
      if (apply) {
        const backup = path.join(backupRoot, rel);
        if (!fs.existsSync(backup)) {
          fs.mkdirSync(path.dirname(backup), { recursive: true });
          fs.copyFileSync(file, backup);
        }
        fs.writeFileSync(file, buffer);
      }
      results.push(row);
    } catch (error) {
      skipped.push({
        file: rel,
        before,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    applied: apply,
    thresholdBytes: threshold,
    filesConsidered: files.length,
    filesChanged: results.length,
    bytesBefore: results.reduce((sum, row) => sum + row.before, 0),
    bytesAfter: results.reduce((sum, row) => sum + row.after, 0),
    bytesSaved: results.reduce((sum, row) => sum + row.saved, 0),
    backupRoot: apply ? backupRoot : null,
    results,
    skipped,
  };
  fs.writeFileSync(reportPath, JSON.stringify(summary, null, 2));
  console.log(
    JSON.stringify(
      { ...summary, results: summary.results.slice(0, 12), skipped: undefined },
      null,
      2
    )
  );
}

await main();
