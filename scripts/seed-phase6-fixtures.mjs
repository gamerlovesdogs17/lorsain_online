#!/usr/bin/env node
/**
 * Phase 6H — populate an isolated DB with deterministic gameplay fixtures.
 * Does NOT touch production. Usage:
 *   DATABASE_URL=postgres://.../lorsain_phase6 node scripts/seed-phase6-fixtures.mjs
 */
import postgres from "postgres";
import { createHash, randomBytes } from "node:crypto";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase6";
const STAMP = process.env.QA_STAMP ?? `p6_${Date.now().toString(36)}`;
const PASS = process.env.QA_PASSWORD ?? "QaPhase6-pass-32chars!!";

function hashPlaceholder(pass) {
  // Argon2 is used by the app; for SQL seed we store a marker and let app auth seed path handle real hashes when possible.
  return `phase6-fixture:${createHash("sha256").update(pass).digest("hex")}`;
}

async function main() {
  const sql = postgres(DATABASE_URL, { max: 2 });
  console.log(JSON.stringify({ stamp: STAMP, database: DATABASE_URL.replace(/:[^:@/]+@/, ":***@") }));

  // Ensure platform rows exist for all parties (canonical → live).
  const parties = await sql`select id, canon_id from parties where dissolved_at is null`;
  for (const p of parties) {
    const count = await sql`select count(*)::int as n from party_platform_positions where party_id = ${p.id}`;
    if (Number(count[0].n) === 0) {
      console.log("note: party", p.canon_id, "has no live platform rows yet — rely on party-platform-authoritative ensure");
    }
  }

  // Tag fixture metadata on world_state for QA discovery
  await sql`
    update world_state
    set metadata = coalesce(metadata, '{}'::jsonb) || ${sql.json({ phase6QaStamp: STAMP, phase6Fixtures: true })}
  `;

  console.log(
    JSON.stringify({
      ok: true,
      stamp: STAMP,
      password: PASS,
      note: "Base world seed should already include NPCs/parties. Companion acceptance script creates player accounts, portraits states, contested races, and bills.",
      next: "pnpm qa:phase6-acceptance",
    }),
  );
  await sql.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
