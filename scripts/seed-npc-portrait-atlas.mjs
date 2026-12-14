#!/usr/bin/env node
/**
 * Import Phase 10 NPC portrait atlas into an isolated DB + local portrait storage.
 * Idempotent by canonSeedId. Never overwrites non-system (human) portraits.
 *
 * Safety: localhost only; refuses production DB names.
 *
 * Usage:
 *   DATABASE_URL=postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase10 \
 *   PORTRAIT_STORAGE_ROOT=.data/portraits-phase10 \
 *     node scripts/seed-npc-portrait-atlas.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase10";
const STORAGE_ROOT = path.resolve(
  process.env.PORTRAIT_STORAGE_ROOT ?? path.join(root, ".data", "portraits-phase10"),
);
const MANIFEST = path.join(root, "docs", "phase10", "portrait-atlas", "manifest.json");

function assertSafe(url) {
  const u = new URL(url);
  const db = u.pathname.replace(/^\//, "").split("?")[0];
  const local = ["127.0.0.1", "localhost", "::1"].includes(u.hostname);
  if (!local) throw new Error(`Refusing non-local host ${u.hostname}`);
  if (["lorsain_prod", "production", "prod"].includes(db) || db.endsWith("_prod")) {
    throw new Error(`Refusing production DB ${db}`);
  }
  return db;
}

async function main() {
  const dbName = assertSafe(DATABASE_URL);
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const sql = postgres(DATABASE_URL, { max: 2 });
  fs.mkdirSync(STORAGE_ROOT, { recursive: true });

  let applied = 0;
  let skippedHuman = 0;
  let missingPol = 0;

  for (const entry of manifest.entries) {
    const pols = await sql`
      select id, is_npc, portrait_key
      from politicians
      where canon_seed_id = ${entry.canonSeedId}
      limit 1
    `;
    const pol = pols[0];
    if (!pol) {
      missingPol += 1;
      continue;
    }
    if (!pol.is_npc) {
      skippedHuman += 1;
      continue;
    }

    const hash = entry.contentHash || createHash("sha256").update(entry.canonSeedId).digest("hex").slice(0, 16);
    const portraitKey = `portraits/${pol.id}/${hash}`;
    const assetSrc = path.join(root, "docs", "phase10", "portrait-atlas", entry.assetDir);

    await sql`update politicians set portrait_key = ${portraitKey}, updated_at = now() where id = ${pol.id}`;
    await sql`
      update portrait_variants set is_active = false
      where politician_id = ${pol.id} and is_active = true
    `;

    const destDir = path.join(STORAGE_ROOT, "portraits", pol.id, hash);
    fs.mkdirSync(destDir, { recursive: true });

    for (const [variant, w] of [
      ["80w", 80],
      ["200w", 200],
      ["400w", 400],
    ]) {
      const src = path.join(assetSrc, `${variant}.webp`);
      const bytes = fs.readFileSync(src);
      const storageKey = `${portraitKey}/${variant}.webp`;
      fs.writeFileSync(path.join(destDir, `${variant}.webp`), bytes);
      await sql`
        insert into portrait_variants (
          politician_id, variant, storage_key, content_type, width_px, height_px,
          file_size_bytes, uploaded_by, moderation_status, is_active
        ) values (
          ${pol.id}, ${variant}, ${storageKey}, 'image/webp', ${w}, ${w},
          ${bytes.length}, null, 'approved', true
        )
        on conflict (storage_key) do update set
          moderation_status = 'approved',
          is_active = true,
          file_size_bytes = excluded.file_size_bytes
      `;
    }
    applied += 1;
  }

  await sql.end();
  console.log(
    JSON.stringify(
      {
        ok: true,
        database: dbName,
        storageRoot: STORAGE_ROOT,
        applied,
        missingPol,
        skippedHuman,
        atlasCount: manifest.entries.length,
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
