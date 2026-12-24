/**
 * Generates local deterministic SVG crisis illustrations under public/crises.
 * Each key gets a stable composition from its name hash and category palette.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const OUT_DIR = path.join(process.cwd(), "public/crises");

const KEYS = {
  wildfire: "fire",
  industrial: "fire",
  flood: "water",
  tsunami: "water",
  hurricane: "storm",
  tornado: "storm",
  winter: "weather",
  heat: "weather",
  solar: "weather",
  earthquake: "earth",
  landslide: "earth",
  avalanche: "earth",
  drought: "earth",
  dust: "earth",
  hail: "earth",
  volcano: "earth",
  pandemic: "health",
  hospital: "health",
  nuclear: "energy",
  power: "energy",
  blackout: "energy",
  cyber: "tech",
  orbit: "tech",
  automation: "tech",
  computing: "tech",
  bank: "economy",
  markets: "economy",
  recession: "economy",
  prices: "economy",
  shortage: "economy",
  port: "economy",
  shipping: "economy",
  strike: "society",
  protest: "society",
  refugees: "society",
  housing: "society",
  government: "society",
  coup: "society",
  war: "society",
  bridge: "society",
  water: "nature",
  pest: "nature",
  globe: "nature",
};

const PALETTES = {
  fire: ["#3a1510", "#b83c1e", "#f3a23c"],
  water: ["#0d2235", "#1e5f86", "#6bc3d9"],
  storm: ["#171d2c", "#3e4b70", "#a8b6d6"],
  weather: ["#1b2431", "#55708f", "#d7e3f0"],
  earth: ["#2a1d14", "#7a5638", "#d0a46f"],
  health: ["#10262a", "#1d6b70", "#8fd3ca"],
  energy: ["#1b1b28", "#4e4a86", "#b6a6f0"],
  tech: ["#0f1c25", "#1f5a6e", "#7cd0d9"],
  economy: ["#1a1c1a", "#4a5d3b", "#c7cf8a"],
  society: ["#1e1928", "#5d456f", "#c7a9df"],
  nature: ["#132218", "#3d6b3e", "#a8d28f"],
};

function hash(value) {
  return createHash("sha256").update(value).digest();
}

function rect(x, y, w, h, fill, opacity = 1) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" opacity="${opacity}"/>`;
}

function circle(cx, cy, r, fill, opacity = 1) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" opacity="${opacity}"/>`;
}

function poly(points, fill, opacity = 1) {
  return `<polygon points="${points}" fill="${fill}" opacity="${opacity}"/>`;
}

function scene(key, palette) {
  const h = hash(key);
  const [bg, mid, light] = palette;
  const pick = (i) => h[i % h.length] / 255;
  let art = "";
  if (["fire", "energy", "earth", "weather"].includes(paletteName(key))) {
    const peak = 180 + Math.round(pick(2) * 70);
    art += poly(`0,360 140,${peak} 280,320 410,${peak - 30} 640,300 640,360`, mid, 0.75);
    for (let i = 0; i < 5; i += 1) {
      const x = 80 + i * 115 + Math.round(pick(i) * 24);
      const height = 60 + Math.round(pick(i + 5) * 95);
      art += poly(
        `${x},340 ${x + 24},${340 - height} ${x + 48},340`,
        i % 2 ? light : mid,
        0.55 + pick(i + 9) * 0.3
      );
    }
    art += circle(490 + Math.round(pick(4) * 60), 84 + Math.round(pick(6) * 30), 34, light, 0.75);
  } else if (["water", "storm", "nature"].includes(paletteName(key))) {
    for (let i = 0; i < 6; i += 1) {
      const y = 178 + i * 30;
      art += `<path d="M0 ${y} C 120 ${y - 28}, 240 ${y + 24}, 360 ${y} S 560 ${y - 20}, 640 ${y + 4} L640 360 L0 360 Z" fill="${
        i % 2 ? mid : light
      }" opacity="${0.28 + i * 0.08}"/>`;
    }
    if (paletteName(key) === "nature") {
      art += poly("0,360 170,200 340,360", mid, 0.85);
      art += poly("250,360 430,170 640,360", mid, 0.65);
      art += circle(500 - Math.round(pick(3) * 90), 96, 36, light, 0.8);
    } else {
      art += circle(500, 104, 52, light, 0.5);
      art += circle(500, 104, 26, bg, 0.55);
    }
  } else if (["health", "tech", "economy"].includes(paletteName(key))) {
    art += rect(70, 230, 500, 12, mid, 0.8);
    for (let i = 0; i < 8; i += 1) {
      const w = 22 + Math.round(pick(i) * 30);
      const height = 40 + Math.round(pick(i + 4) * 120);
      art += rect(100 + i * 58, 230 - height, w, height, i % 2 ? light : mid, 0.8);
    }
    art += `<polyline points="90,110 180,${140 - Math.round(pick(1) * 50)} 270,90 360,${120 - Math.round(pick(2) * 40)} 450,60 560,${90 - Math.round(pick(3) * 30)}" fill="none" stroke="${light}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>`;
  } else {
    art += rect(0, 250, 640, 110, mid, 0.55);
    for (let i = 0; i < 6; i += 1) {
      const x = 86 + i * 88;
      const height = 70 + Math.round(pick(i) * 55);
      art += rect(x, 250 - height, 34, height, light, 0.5);
      art += poly(
        `${x - 8},${250 - height} ${x + 17},${226 - height} ${x + 42},${250 - height}`,
        mid,
        0.9
      );
    }
    art += circle(320, 104, 44, light, 0.55);
  }
  return art;
}

function paletteName(key) {
  return KEYS[key] ?? "society";
}

mkdirSync(OUT_DIR, { recursive: true });
for (const [key, family] of Object.entries(KEYS)) {
  const palette = PALETTES[family];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" role="img" aria-label="${key} illustration">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${palette[0]}"/><stop offset="1" stop-color="${palette[1]}"/></linearGradient></defs>
<rect width="640" height="360" fill="url(#g)"/>
${scene(key, palette)}
<rect x="0" y="0" width="640" height="360" fill="${palette[0]}" opacity="0.12"/>
</svg>
`;
  writeFileSync(path.join(OUT_DIR, `${key}.svg`), svg, "utf8");
}
console.log(`Wrote ${Object.keys(KEYS).length} crisis illustrations to public/crises.`);
