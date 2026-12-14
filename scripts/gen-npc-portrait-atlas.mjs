#!/usr/bin/env node
/**
 * Generate deterministic NPC portrait atlas using DiceBear Lorelei (CC0 1.0).
 * Non-photographic illustrated identities — not AI imagery, not stock photos.
 *
 * Style license: Lorelei remix by Lisa Wischofsky / CC0 1.0
 * DiceBear software: MIT
 *
 * Output: docs/phase10/portrait-atlas/assets/{canonSeedId}/{80w|200w|400w}.webp
 * Manifest: docs/phase10/portrait-atlas/manifest.json
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { createAvatar } from "@dicebear/core";
import { lorelei } from "@dicebear/collection";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const figuresPath = path.join(root, "packages", "content", "terena", "terena_starting_figures.json");
const outRoot = path.join(root, "docs", "phase10", "portrait-atlas");
const assetsRoot = path.join(outRoot, "assets");

const PRIORITY_ROLES = new Set([
  "president",
  "minister",
  "party_leader",
  "assembly_speaker",
  "faction_chair",
  "floor_leader",
  "whip",
  "chief_justice",
  "governor",
  "notable",
]);

const ROLE_RANK = {
  president: 0,
  assembly_speaker: 1,
  party_leader: 2,
  minister: 3,
  floor_leader: 4,
  whip: 5,
  faction_chair: 6,
  chief_justice: 7,
  governor: 8,
  notable: 9,
};

function loadSharp() {
  try {
    return createRequire(path.join(root, "apps/web/package.json"))("sharp");
  } catch {
    return createRequire(path.join(root, "package.json"))("sharp");
  }
}

function pickPriority(figures, limit = 56) {
  const scored = [];
  for (const f of figures) {
    const roles = (f.roles || []).map((r) => (typeof r === "string" ? r : r.type));
    const hit = roles.filter((t) => PRIORITY_ROLES.has(t));
    if (!hit.length) continue;
    const rank = Math.min(...hit.map((t) => ROLE_RANK[t] ?? 99));
    scored.push({ f, roles: hit, rank });
  }
  scored.sort((a, b) => a.rank - b.rank || a.f.id.localeCompare(b.f.id));
  // Cap notables/governors after core leadership
  const out = [];
  let notables = 0;
  let governors = 0;
  for (const row of scored) {
    if (row.roles.includes("notable") && !row.roles.some((r) => r !== "notable")) {
      if (notables >= 12) continue;
      notables += 1;
    }
    if (row.roles.includes("governor") && row.roles.every((r) => r === "governor" || r === "assembly_member")) {
      if (governors >= 8) continue;
      governors += 1;
    }
    out.push(row);
    if (out.length >= limit) break;
  }
  return out;
}

async function main() {
  const sharp = loadSharp();
  const figures = JSON.parse(fs.readFileSync(figuresPath, "utf8")).figures;
  const selected = pickPriority(figures, 56);
  fs.mkdirSync(assetsRoot, { recursive: true });

  const entries = [];
  for (const { f, roles, rank } of selected) {
    const seed = `lorsain-terena-${f.id}-${f.name}`;
    const dir = path.join(assetsRoot, f.id);
    fs.mkdirSync(dir, { recursive: true });
    const svg = createAvatar(lorelei, {
      seed,
      size: 400,
      backgroundColor: ["0b1c33", "1a3352", "243b53", "2f4858", "334e68"],
    }).toString();

    const hashes = {};
    fs.writeFileSync(path.join(dir, "source.svg"), svg);
    for (const size of [80, 200, 400]) {
      const outPath = path.join(dir, `${size}w.webp`);
      await sharp(Buffer.from(svg)).resize(size, size).webp({ quality: 90 }).toFile(outPath);
      const bytes = fs.readFileSync(outPath);
      hashes[`${size}w`] = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
    }

    entries.push({
      canonSeedId: f.id,
      name: f.name,
      partyId: f.party_id ?? null,
      roles,
      significanceRank: rank,
      seed,
      style: "dicebear-lorelei",
      license: "CC0-1.0",
      attribution: "Lorelei (DiceBear remix of Lisa Wischofsky) — CC0 1.0",
      assetDir: `assets/${f.id}`,
      contentHash: hashes["200w"],
      approvalStatus: "approved-system-atlas",
    });
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    style: "dicebear/lorelei",
    styleLicense: "CC0-1.0",
    softwareLicense: "MIT (DiceBear)",
    note: "Deterministic illustrated NPC identities. Not AI-generated photographs. Not real-world politicians.",
    count: entries.length,
    entries,
  };
  fs.writeFileSync(path.join(outRoot, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify({ ok: true, count: entries.length, outRoot }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
