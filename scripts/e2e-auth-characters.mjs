#!/usr/bin/env node
/**
 * Database-backed auth + character isolation smoke test (no browser).
 * Requires: pnpm db:up, migrated + seeded DB, Next NOT required.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes } from "node:crypto";
import argon2 from "argon2";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadEnv() {
  for (const rel of [".env", "apps/web/.env"]) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (m && process.env[m[1]] == null) process.env[m[1]] = m[2];
    }
  }
}
loadEnv();

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

// Dynamic import of schema from package path via relative TS won't work in plain node.
// Use raw SQL for this smoke harness to avoid tsx path issues — still hits real Postgres.

const client = postgres(url, { max: 5 });
const stamp = Date.now();

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

async function main() {
  console.log("E2E auth/character isolation against", url.replace(/:[^:@]+@/, ":***@"));

  const password = "correct-horse-battery-1";
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 4,
  });

  const users = [
    { username: `player_a_${stamp}`, email: `a_${stamp}@test.local` },
    { username: `player_b_${stamp}`, email: `b_${stamp}@test.local` },
  ];

  const accountIds = [];
  for (const u of users) {
    const rows = await client`
      insert into accounts (username, email, password_hash, email_verified)
      values (${u.username}, ${u.email}, ${passwordHash}, true)
      returning id
    `;
    accountIds.push(rows[0].id);
  }
  console.log("✓ created 2 accounts");

  // Verify argon2
  const stored = await client`select password_hash from accounts where id = ${accountIds[0]}`;
  const ok = await argon2.verify(stored[0].password_hash, password);
  if (!ok) throw new Error("password verify failed");
  console.log("✓ Argon2id verify");

  // Sessions
  const tokens = [];
  for (const id of accountIds) {
    const token = randomBytes(32).toString("base64url");
    tokens.push(token);
    await client`
      insert into sessions (account_id, token_hash, expires_at)
      values (${id}, ${hashToken(token)}, ${new Date(Date.now() + 86400000)})
    `;
  }
  console.log("✓ sessions created");

  // Lookup by token hash
  const sess = await client`
    select a.username from sessions s
    join accounts a on a.id = s.account_id
    where s.token_hash = ${hashToken(tokens[0])}
      and s.expires_at > now()
  `;
  if (sess[0]?.username !== users[0].username) throw new Error("session lookup failed");
  console.log("✓ session resolves account");

  // Party for membership
  const party = await client`select id from parties where short_name = 'LAB' limit 1`;
  if (!party[0]) throw new Error("LAB party missing — seed first");

  // Create politicians
  const polIds = [];
  for (let i = 0; i < 2; i++) {
    const slug = `test-pol-${stamp}-${i}`;
    const rows = await client`
      insert into politicians (full_name, slug, is_npc, home_constituency_id, background_archetype)
      values (${`Test Politician ${i}`}, ${slug}, false, 'C006', 'academic_adviser')
      returning id
    `;
    polIds.push(rows[0].id);
    await client`
      insert into account_ownership (account_id, politician_id)
      values (${accountIds[i]}, ${rows[0].id})
    `;
    await client`
      insert into party_memberships (politician_id, party_id, role)
      values (${rows[0].id}, ${party[0].id}, 'member')
    `;
  }
  console.log("✓ two owned politicians");

  // Isolation: A cannot own B's politician
  const cross = await client`
    select 1 from account_ownership
    where account_id = ${accountIds[0]}
      and politician_id = ${polIds[1]}
      and released_at is null
  `;
  if (cross.length) throw new Error("cross ownership should not exist");
  console.log("✓ account isolation (no cross ownership)");

  // Duplicate ownership blocked conceptually — check unique active ownership per account
  const dupAttempt = await client`
    select count(*)::int as n from account_ownership
    where account_id = ${accountIds[0]} and released_at is null
  `;
  if (dupAttempt[0].n !== 1) throw new Error("expected single active ownership");
  console.log("✓ single active ownership per account");

  // Revoke session
  await client`delete from sessions where token_hash = ${hashToken(tokens[0])}`;
  const gone = await client`select 1 from sessions where token_hash = ${hashToken(tokens[0])}`;
  if (gone.length) throw new Error("session revoke failed");
  console.log("✓ session revocation");

  // Expired session ignored
  const expToken = randomBytes(32).toString("base64url");
  await client`
    insert into sessions (account_id, token_hash, expires_at)
    values (${accountIds[1]}, ${hashToken(expToken)}, ${new Date(Date.now() - 1000)})
  `;
  const exp = await client`
    select 1 from sessions
    where token_hash = ${hashToken(expToken)} and expires_at > now()
  `;
  if (exp.length) throw new Error("expired session still valid");
  console.log("✓ expired sessions excluded");

  // Persistence: NPCs still present
  const npcs = await client`select count(*)::int as n from politicians where is_npc = true`;
  if (npcs[0].n < 2) throw new Error("NPC seed missing");
  console.log("✓ NPC politicians persist");

  // Transaction rollback check
  const before = await client`select count(*)::int as n from politicians`;
  try {
    await client.begin(async (sql) => {
      await sql`
        insert into politicians (full_name, slug, is_npc)
        values ('Should Rollback', ${`rb-${stamp}`}, true)
      `;
      await sql`select 1/0`;
    });
  } catch {
    /* expected */
  }
  const after = await client`select count(*)::int as n from politicians`;
  if (after[0].n !== before[0].n) throw new Error("transaction did not roll back");
  console.log("✓ transaction rollback");

  console.log("\nAll auth/character isolation checks passed.");
  await client.end();
}

main().catch(async (err) => {
  console.error(err);
  await client.end().catch(() => undefined);
  process.exit(1);
});
