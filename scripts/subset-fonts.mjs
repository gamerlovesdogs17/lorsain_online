#!/usr/bin/env node
/**
 * Subset Source Serif 4 / Source Sans 3 to Latin + Latin Extended-A/B
 * for Terena names (accents) while dropping unused CJK/etc from the full VF files.
 *
 * Usage: node scripts/subset-fonts.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fontDir = path.join(root, "apps/web/public/fonts");
const backupDir = path.join(root, ".data/fonts-full-backup");

// Latin + Latin-1 Supplement + Latin Extended-A/B + common punctuation / digits / currency
// Covers names like José, Renée, Łukas, Žydlo, Åsa, etc.
function buildCharset() {
  const chars = new Set();
  const ranges = [
    [0x0020, 0x007e], // Basic Latin
    [0x00a0, 0x00ff], // Latin-1 Supplement
    [0x0100, 0x017f], // Latin Extended-A
    [0x0180, 0x024f], // Latin Extended-B
    [0x2010, 0x2027], // dashes / quotes
    [0x2030, 0x203a],
    [0x20ac, 0x20ac], // euro
  ];
  for (const [a, b] of ranges) {
    for (let cp = a; cp <= b; cp++) chars.add(String.fromCodePoint(cp));
  }
  // Explicit extras used in UI
  for (const ch of "·•—–…←→×≈") chars.add(ch);
  return [...chars].join("");
}

async function subsetOne(filename) {
  const src = path.join(fontDir, filename);
  if (!fs.existsSync(src)) {
    console.warn("skip missing", filename);
    return null;
  }
  fs.mkdirSync(backupDir, { recursive: true });
  const backup = path.join(backupDir, filename);
  if (!fs.existsSync(backup)) fs.copyFileSync(src, backup);

  const input = fs.readFileSync(src);
  const before = input.length;
  const text = buildCharset();
  const out = await subsetFont(input, text, {
    targetFormat: "woff2",
  });
  fs.writeFileSync(src, out);
  const after = out.length;
  console.log(
    `${filename}: ${(before / 1024).toFixed(1)} KiB → ${(after / 1024).toFixed(1)} KiB (−${(((before - after) / before) * 100).toFixed(0)}%)`,
  );
  return { filename, before, after };
}

const files = [
  "source-serif-4.woff2",
  "source-serif-4-italic.woff2",
  "source-sans-3.woff2",
  "source-sans-3-italic.woff2",
];

const results = [];
for (const f of files) results.push(await subsetOne(f));

const loaded = results.filter(Boolean);
const initialPair = loaded.filter((r) => !r.filename.includes("italic"));
const initialSum = initialPair.reduce((s, r) => s + r.after, 0);
console.log(`\nInitial-load pair (serif+sans normal): ${(initialSum / 1024).toFixed(1)} KiB`);
console.log(`All four files: ${(loaded.reduce((s, r) => s + r.after, 0) / 1024).toFixed(1)} KiB`);
fs.writeFileSync(
  path.join(root, "docs/qa/phase1/font-subset-report.json"),
  JSON.stringify({ at: new Date().toISOString(), results: loaded, initialPairKiB: initialSum / 1024 }, null, 2),
);
