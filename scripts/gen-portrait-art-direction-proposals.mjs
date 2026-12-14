/**
 * Generate portrait art-direction comparison sheet (does NOT replace the live atlas).
 * DiceBear styles only — CC0 / MIT. No AI photographic generation.
 */
import { createAvatar } from "@dicebear/core";
import {
  lorelei,
  notionists,
  personas,
  adventurer,
  avataaarsNeutral,
} from "@dicebear/collection";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const sharpPath = require.resolve("sharp", { paths: [path.resolve("apps/web")] });
const sharp = require(sharpPath);

const OUT = path.resolve("docs/phase10/portrait-proposals");
fs.mkdirSync(OUT, { recursive: true });

const subjects = [
  { id: "president", name: "Mara Velic", seed: "lorsain-proposal-president-MaraVelic", role: "President" },
  { id: "minister", name: "Felix Ard", seed: "lorsain-proposal-minister-FelixArd", role: "Finance minister" },
  { id: "young-legislator", name: "Cora Venn", seed: "lorsain-proposal-young-CoraVenn", role: "Young legislator" },
  { id: "opposition", name: "Tomas Kalen", seed: "lorsain-proposal-opp-TomasKalen", role: "Opposition leader" },
  { id: "ordinary", name: "Aria Quill", seed: "lorsain-proposal-ordinary-AriaQuill", role: "Ordinary politician" },
  { id: "party-official", name: "Daria Soren", seed: "lorsain-proposal-official-DariaSoren", role: "Party / Speaker" },
];

const styles = [
  {
    id: "lorelei-current",
    label: "A — Lorelei (current atlas)",
    license: "CC0-1.0",
    note: "Current Phase 10 atlas. Distinct, but can read youthful/cartoonish.",
    create: (seed) =>
      createAvatar(lorelei, {
        seed,
        backgroundColor: ["b6e3f4", "c0aede", "d1d4f9", "ffd5dc", "ffdfbf"],
      }),
  },
  {
    id: "lorelei-restrained",
    label: "A2 — Lorelei restrained",
    license: "CC0-1.0",
    note: "Same family with glasses/earrings disabled where supported; still illustrated.",
    create: (seed) =>
      createAvatar(lorelei, {
        seed,
        backgroundColor: ["e8eef4", "dde5ee", "f0ebe3"],
        glassesProbability: 0,
        earringsProbability: 0,
      }),
  },
  {
    id: "notionists",
    label: "B — Notionists",
    license: "CC0-1.0 (DiceBear)",
    note: "More mature illustrated faces; still stylized, less adolescent.",
    create: (seed) =>
      createAvatar(notionists, {
        seed,
        backgroundColor: ["e8eef4", "f4efe6", "e6ebe8"],
      }),
  },
  {
    id: "personas",
    label: "C — Personas",
    license: "CC0-1.0 (DiceBear)",
    note: "Editorial illustrated look; check small-size legibility.",
    create: (seed) =>
      createAvatar(personas, {
        seed,
        backgroundColor: ["eef2f6", "f5f0ea"],
      }),
  },
  {
    id: "adventurer",
    label: "D — Adventurer",
    license: "CC0-1.0 (DiceBear)",
    note: "Broader age/face variation; can feel less institutional.",
    create: (seed) =>
      createAvatar(adventurer, {
        seed,
        backgroundColor: ["e8eef4", "efe8df"],
      }),
  },
  {
    id: "avataaars-neutral",
    label: "E — Avataaars Neutral",
    license: "CC0-1.0 (DiceBear)",
    note: "Cleaner facial plates; still cartoon. Included for contrast only.",
    create: (seed) =>
      createAvatar(avataaarsNeutral, {
        seed,
        backgroundColor: ["e8eef4"],
      }),
  },
];

const rows = [];
for (const style of styles) {
  const dir = path.join(OUT, style.id);
  fs.mkdirSync(dir, { recursive: true });
  for (const sub of subjects) {
    const svg = style.create(sub.seed).toString();
    const svgPath = path.join(dir, `${sub.id}.svg`);
    const webpPath = path.join(dir, `${sub.id}-200.webp`);
    fs.writeFileSync(svgPath, svg);
    await sharp(Buffer.from(svg)).resize(200, 200).webp({ quality: 88 }).toFile(webpPath);
  }
  rows.push(style);
}

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/>
<title>Lorsain portrait art-direction proposals</title>
<style>
body{font-family:Georgia,serif;background:#10161c;color:#e8eef4;margin:0;padding:2rem;}
h1{margin:0 0 .5rem} .sub{color:#9aa7b5;max-width:48rem;margin-bottom:1.5rem}
.style{margin:2rem 0;padding:1rem;border:1px solid #2a3542;border-radius:8px;background:#161e26}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:1rem}
figure{margin:0} img{width:100%;border-radius:6px;background:#0b1015;display:block}
figcaption{font-size:.78rem;margin-top:.4rem;line-height:1.3}
.meta{color:#8b98a6;font-size:.75rem}
</style></head><body>
<h1>Portrait art-direction proposals</h1>
<p class="sub">Stakeholder selection sheet only. Live atlas remains Lorelei until an option is explicitly approved.
No AI photographic generation. DiceBear illustrated styles (CC0 / MIT software).</p>
${rows
  .map(
    (s) => `<section class="style"><h2>${s.label}</h2>
<p class="meta">${s.license} — ${s.note}</p>
<div class="grid">${subjects
  .map(
    (sub) => `<figure><img src="${s.id}/${sub.id}-200.webp" alt="${sub.name}" width="140" height="140"/>
<figcaption><strong>${sub.name}</strong><br/>${sub.role}</figcaption></figure>`,
  )
  .join("")}</div></section>`,
  )
  .join("\n")}
</body></html>`;

fs.writeFileSync(path.join(OUT, "index.html"), html);
fs.writeFileSync(
  path.join(OUT, "README.md"),
  `# Portrait art-direction proposals

Open \`index.html\`.

Live atlas is **not** replaced. Choose a direction before regenerating production NPC coverage.

| Option | Style | Notes |
| --- | --- | --- |
${rows.map((r) => `| ${r.label} | \`${r.id}\` | ${r.note} |`).join("\n")}
`,
);
console.log("wrote", OUT, "styles", rows.length);
