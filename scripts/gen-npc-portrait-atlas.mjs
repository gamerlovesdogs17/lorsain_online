#!/usr/bin/env node
/**
 * Generate deterministic NPC portrait atlas using DiceBear Notionists (CC0 1.0).
 * Stakeholder-selected Phase 10 art direction (isolated development atlas).
 *
 * Style: Notionists by Zoish — CC0 1.0
 *   https://heyzoish.gumroad.com/l/notionists
 * DiceBear software: MIT (@dicebear/collection 9.2.2)
 *
 * Previous Lorelei atlas (if present) is copied to
 * docs/phase10/portrait-atlas-lorelei-backup/ before overwrite.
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
import { notionists } from "@dicebear/collection";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const figuresPath = path.join(root, "packages", "content", "terena", "terena_starting_figures.json");
const outRoot = path.join(root, "docs", "phase10", "portrait-atlas");
const loreleiBackup = path.join(root, "docs", "phase10", "portrait-atlas-lorelei-backup");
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

/** Muted slate / cream / gray — editorial, not saturated cartoon fills. */
const BACKGROUNDS = ["e8eef4", "f4efe6", "e6ebe8", "dde3ea", "f0ebe3", "e9ecef"];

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

function archiveLoreleiIfNeeded() {
  const man = path.join(outRoot, "manifest.json");
  if (!fs.existsSync(man)) return;
  const prev = JSON.parse(fs.readFileSync(man, "utf8"));
  if (!String(prev.style || "").includes("lorelei")) return;
  if (fs.existsSync(loreleiBackup)) {
    console.log("Lorelei backup already present — leaving in place.");
    return;
  }
  fs.cpSync(outRoot, loreleiBackup, { recursive: true });
  console.log("Archived Lorelei atlas →", path.relative(root, loreleiBackup));
}

async function main() {
  const expand = process.argv.includes("--expand");
  const limit = expand ? 200 : 56;
  const sharp = loadSharp();
  const figures = JSON.parse(fs.readFileSync(figuresPath, "utf8")).figures;
  const selected = expand
    ? figures
        .map((f) => {
          const roles = (f.roles || []).map((r) => (typeof r === "string" ? r : r.type));
          const hit = roles.filter((t) => PRIORITY_ROLES.has(t));
          const rank = hit.length ? Math.min(...hit.map((t) => ROLE_RANK[t] ?? 99)) : 50;
          return { f, roles: hit.length ? hit : ["assembly_member"], rank };
        })
        .sort((a, b) => a.rank - b.rank || a.f.id.localeCompare(b.f.id))
        .slice(0, limit)
    : pickPriority(figures, limit);

  archiveLoreleiIfNeeded();
  fs.mkdirSync(assetsRoot, { recursive: true });

  const entries = [];
  for (const { f, roles, rank } of selected) {
    // Preserve canonical seed identity across style switches.
    const seed = `lorsain-terena-${f.id}-${f.name}`;
    const dir = path.join(assetsRoot, f.id);
    fs.mkdirSync(dir, { recursive: true });
    const svg = createAvatar(notionists, {
      seed,
      size: 400,
      backgroundColor: BACKGROUNDS,
      gestureProbability: 0,
      glassesProbability: 0.12,
      beardProbability: 0.28,
      bodyIconProbability: 0,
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
      style: "dicebear-notionists",
      generatorVersion: "9.2.2",
      license: "CC0-1.0",
      attribution:
        "Notionists by Zoish via DiceBear — CC0 1.0 (https://heyzoish.gumroad.com/l/notionists)",
      assetDir: `assets/${f.id}`,
      contentHash: hashes["200w"],
      approvalStatus: "approved-system-atlas",
    });
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    style: "dicebear/notionists",
    styleLicense: "CC0-1.0",
    styleCreator: "Zoish",
    styleSource: "https://heyzoish.gumroad.com/l/notionists",
    softwareLicense: "MIT (DiceBear)",
    generatorPackage: "@dicebear/collection@9.2.2",
    artDirection:
      "Muted slate/cream backgrounds; gestureProbability 0; low glasses; editorial Notionists plates.",
    note: "Deterministic illustrated NPC identities. Not AI-generated photographs. Not real-world politicians. Isolated development atlas — not a production deploy authorization.",
    priorStyleBackup: fs.existsSync(loreleiBackup)
      ? "docs/phase10/portrait-atlas-lorelei-backup"
      : null,
    count: entries.length,
    entries,
  };
  fs.writeFileSync(path.join(outRoot, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify({ ok: true, count: entries.length, style: manifest.style, outRoot }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
