/**
 * Rasterize branding contact sheet to docs/qa/phase8/branding-contact-sheet.png
 * Uses sharp if available; otherwise writes a self-contained SVG that stakeholders
 * can open, and attempts PNG via sharp from workspace.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const conceptsDir = path.join(root, "apps/web/public/brand/concepts");
const markPath = path.join(root, "apps/web/public/brand/lorsain-mark.svg");
const outPng = path.join(root, "docs/qa/phase8/branding-contact-sheet.png");
const outSvg = path.join(root, "docs/qa/phase8/branding-contact-sheet-embed.svg");

const concepts = [
  { id: "current", label: "Current production mark", file: markPath, note: "Parliamentary dome + L (unchanged until approval)" },
  { id: "A", label: "A — Monogram", file: path.join(conceptsDir, "concept-a-monogram.svg"), note: "Recommended default" },
  { id: "B", label: "B — Hemicycle", file: path.join(conceptsDir, "concept-b-hemicycle.svg"), note: "Legislative without a building" },
  { id: "C", label: "C — Civic emblem", file: path.join(conceptsDir, "concept-c-civic-emblem.svg"), note: "Geometric diamond" },
  { id: "D", label: "D — Typographic", file: path.join(conceptsDir, "concept-d-typographic.svg"), note: "Minimal Lo tile" },
  { id: "E", label: "E — Institutional", file: path.join(conceptsDir, "concept-e-institution.svg"), note: "Interlocking arcs" },
];

function embedSvg(file) {
  const raw = readFileSync(file, "utf8");
  // Strip XML declaration / doctype for embedding
  return raw
    .replace(/<\?xml[^>]*>/i, "")
    .replace(/<!DOCTYPE[^>]*>/i, "")
    .trim();
}

function dataUri(file) {
  const raw = readFileSync(file);
  return `data:image/svg+xml;base64,${raw.toString("base64")}`;
}

const rowH = 220;
const pad = 32;
const width = 1100;
const height = pad * 2 + 80 + concepts.length * rowH;

const rows = concepts
  .map((c, i) => {
    const y = pad + 80 + i * rowH;
    const uri = dataUri(c.file);
    return `
    <g transform="translate(0 ${y})">
      <rect x="${pad}" y="0" width="${width - pad * 2}" height="${rowH - 16}" rx="12" fill="#ffffff" stroke="#d5dbe3"/>
      <text x="${pad + 20}" y="32" font-family="Georgia, serif" font-size="22" fill="#0b111c">${c.label}</text>
      <text x="${pad + 20}" y="54" font-family="Segoe UI, sans-serif" font-size="13" fill="#555">${c.note}</text>
      <image href="${uri}" x="${pad + 20}" y="72" width="16" height="16"/>
      <text x="${pad + 42}" y="85" font-family="Segoe UI, sans-serif" font-size="11" fill="#555">16</text>
      <image href="${uri}" x="${pad + 80}" y="64" width="32" height="32"/>
      <text x="${pad + 118}" y="85" font-family="Segoe UI, sans-serif" font-size="11" fill="#555">32</text>
      <image href="${uri}" x="${pad + 160}" y="69" width="22" height="22"/>
      <text x="${pad + 188}" y="85" font-family="Segoe UI, sans-serif" font-size="11" fill="#555">nav</text>
      <image href="${uri}" x="${pad + 240}" y="48" width="96" height="96"/>
      <text x="${pad + 270}" y="160" font-family="Segoe UI, sans-serif" font-size="11" fill="#555">large</text>
      <rect x="${pad + 380}" y="70" width="200" height="48" rx="8" fill="#f4f6f9" stroke="#d5dbe3"/>
      <image href="${uri}" x="${pad + 394}" y="83" width="22" height="22"/>
      <text x="${pad + 426}" y="101" font-family="Georgia, serif" font-size="18" fill="#0b111c">Lorsain</text>
      <rect x="${pad + 600}" y="70" width="200" height="48" rx="8" fill="#0b111c"/>
      <image href="${uri}" x="${pad + 614}" y="83" width="22" height="22"/>
      <text x="${pad + 646}" y="101" font-family="Georgia, serif" font-size="18" fill="#eef2f8">Lorsain</text>
    </g>`;
  })
  .join("\n");

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#f4f6f9"/>
  <text x="${pad}" y="${pad + 28}" font-family="Georgia, serif" font-size="28" fill="#0b111c">Lorsain branding concepts — Phase 8G</text>
  <text x="${pad}" y="${pad + 52}" font-family="Segoe UI, sans-serif" font-size="13" fill="#555">Stakeholder contact sheet. Production mark is not replaced until approval. Favicon / nav / large / light &amp; dark wordmark.</text>
  ${rows}
</svg>`;

writeFileSync(outSvg, svg, "utf8");
console.log("Wrote", outSvg);

const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = require("sharp");
} catch {
  try {
    sharp = require(path.join(root, "node_modules/sharp"));
  } catch {
    sharp = null;
  }
}

if (!sharp) {
  console.warn("sharp not installed — SVG embed written; PNG requires sharp");
  process.exit(0);
}

await sharp(Buffer.from(svg))
  .png()
  .toFile(outPng);
console.log("Wrote", outPng, existsSync(outPng));
