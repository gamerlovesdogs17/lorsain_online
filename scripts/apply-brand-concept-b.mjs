/**
 * Apply stakeholder-approved Concept B (hemicycle) as the production Lorsain mark
 * and regenerate favicon / apple / PWA PNG sizes.
 */
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const brand = path.join(root, "apps/web/public/brand");
const conceptB = path.join(brand, "concepts/concept-b-hemicycle.svg");
const mark = path.join(brand, "lorsain-mark.svg");
const legacy = path.join(brand, "lorsain-mark-legacy-dome.svg");

const productionSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img" aria-label="Lorsain">
  <!-- Concept B — abstract parliamentary hemicycle (stakeholder-approved Phase 8G) -->
  <rect width="32" height="32" rx="6" fill="#0b111c"/>
  <path d="M5 24 A11 11 0 0 1 27 24" fill="none" stroke="#5a7d8c" stroke-width="1.4"/>
  <path d="M7.5 24 A8.5 8.5 0 0 1 24.5 24" fill="none" stroke="#3d5a80" stroke-width="1.4"/>
  <path d="M10 24 A6 6 0 0 1 22 24" fill="none" stroke="#c9a227" stroke-width="1.6"/>
  <circle cx="16" cy="22.5" r="1.6" fill="#eef2f8"/>
  <circle cx="11.2" cy="20.2" r="1.1" fill="#eef2f8"/>
  <circle cx="20.8" cy="20.2" r="1.1" fill="#eef2f8"/>
  <circle cx="8.4" cy="16.8" r="1" fill="#9bb0c0"/>
  <circle cx="23.6" cy="16.8" r="1" fill="#9bb0c0"/>
</svg>
`;

// Preserve prior dome mark once.
try {
  const current = readFileSync(mark, "utf8");
  if (/parliamentary|Civic dome|Monogram L/i.test(current) || current.includes("dome")) {
    copyFileSync(mark, legacy);
    console.log("Preserved legacy dome mark →", path.relative(root, legacy));
  }
} catch {
  /* ignore */
}

writeFileSync(mark, productionSvg, "utf8");
console.log("Wrote production mark from Concept B →", path.relative(root, mark));

const require = createRequire(pathToFileURL(path.join(root, "apps/web/package.json")));
const sharp = require("sharp");
const svgBuf = Buffer.from(productionSvg);

const sizes = [
  { file: "favicon-16.png", size: 16 },
  { file: "favicon-32.png", size: 32 },
  { file: "lorsain-mark-16.png", size: 16 },
  { file: "lorsain-mark-32.png", size: 32 },
  { file: "lorsain-mark-48.png", size: 48 },
  { file: "lorsain-mark-180.png", size: 180 },
  { file: "lorsain-mark-192.png", size: 192 },
  { file: "lorsain-mark-512.png", size: 512 },
];

for (const { file, size } of sizes) {
  const out = path.join(brand, file);
  await sharp(svgBuf).resize(size, size).png().toFile(out);
  console.log("Wrote", file);
}

console.log("Concept B applied.");
