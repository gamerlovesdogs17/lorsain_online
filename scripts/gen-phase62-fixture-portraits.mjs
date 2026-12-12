#!/usr/bin/env node
/**
 * Generate distinct non-AI fixture portrait WebPs (procedural SVG → sharp).
 * Project test fixtures — not photographic AI imagery.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "qa", "phase62", "fixture-portraits");

const specs = [
  { id: "ava", bg: "#3d5a6c", accent: "#c4a35a", label: "AM" },
  { id: "bram", bg: "#5c4033", accent: "#8fbc8f", label: "BH" },
  { id: "cora", bg: "#4a6741", accent: "#d4a574", label: "CV" },
];

function svgFor(spec, size) {
  return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${spec.bg}"/>
      <stop offset="100%" stop-color="${spec.accent}"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="url(#g)"/>
  <circle cx="${size * 0.5}" cy="${size * 0.38}" r="${size * 0.18}" fill="#f2e8d5" opacity="0.95"/>
  <ellipse cx="${size * 0.5}" cy="${size * 0.78}" rx="${size * 0.28}" ry="${size * 0.22}" fill="#f2e8d5" opacity="0.95"/>
  <text x="50%" y="52%" text-anchor="middle" font-family="Georgia, serif" font-size="${Math.round(size * 0.14)}" fill="#1a1a1a">${spec.label}</text>
</svg>`);
}

async function loadSharp() {
  try {
    return (await import("sharp")).default;
  } catch {
    const require = createRequire(path.join(root, "apps/web/package.json"));
    return require("sharp");
  }
}

async function main() {
  const sharp = await loadSharp();
  fs.mkdirSync(outDir, { recursive: true });
  for (const spec of specs) {
    for (const size of [80, 200, 400]) {
      const svg = svgFor(spec, size);
      const base = path.join(outDir, `${spec.id}-${size}w`);
      fs.writeFileSync(`${base}.svg`, svg);
      await sharp(svg).webp({ quality: 88 }).toFile(`${base}.webp`);
    }
  }
  console.log(JSON.stringify({ ok: true, outDir, specs: specs.map((s) => s.id) }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
