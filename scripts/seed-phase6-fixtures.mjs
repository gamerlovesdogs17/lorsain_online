#!/usr/bin/env node
/**
 * Phase 6.1 — deterministic populated QA world fixtures.
 *
 * Safety: refuses production URLs and unapproved database names unless
 * ALLOW_PHASE61_FIXTURES=1 and DATABASE_URL host is localhost/127.0.0.1.
 *
 * Idempotent: uses a stable stamp key in world_state.metadata; re-runs update
 * the same fixture politicians rather than creating uncontrolled duplicates.
 *
 * Usage:
 *   DATABASE_URL=postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase6 \
 *     node scripts/seed-phase6-fixtures.mjs
 */
import argon2 from "argon2";
import postgres from "postgres";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase6";
const STAMP = process.env.QA_STAMP ?? "phase61_fixed";
const PASS = process.env.QA_PASSWORD ?? "QaPhase61-pass-32chars!!";

const BLOCKED_DB_NAMES = new Set(["lorsain", "lorsain_prod", "production", "prod"]);
const ALLOWED_DB_PREFIXES = ["lorsain_phase", "lorsain_qa", "lorsain_dev", "lorsain_local"];

function assertSafeDatabase(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("DATABASE_URL is not a valid URL");
  }
  const host = parsed.hostname;
  const dbName = (parsed.pathname || "/").replace(/^\//, "").split("?")[0];
  const local = host === "127.0.0.1" || host === "localhost" || host === "::1";
  if (!local && process.env.ALLOW_PHASE61_FIXTURES !== "1") {
    throw new Error(
      `Refusing fixtures against non-local host ${host}. Set ALLOW_PHASE61_FIXTURES=1 only for approved isolated DBs.`,
    );
  }
  if (BLOCKED_DB_NAMES.has(dbName) || dbName.endsWith("_prod") || dbName.includes("production")) {
    throw new Error(`Refusing fixtures against blocked database name: ${dbName}`);
  }
  const approved =
    ALLOWED_DB_PREFIXES.some((p) => dbName.startsWith(p)) ||
    process.env.ALLOW_PHASE61_FIXTURES === "1";
  if (!approved) {
    throw new Error(
      `Database ${dbName} is not an approved QA name. Use lorsain_phase* / lorsain_qa* or set ALLOW_PHASE61_FIXTURES=1.`,
    );
  }
  return { host, dbName };
}

/** Tiny 1×1 webp fallback if fixture assets are missing. */
const TINY_WEBP = Buffer.from(
  "UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=",
  "base64",
);

const FIXTURE_PORTRAIT_ROOT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "docs",
  "qa",
  "phase62",
  "fixture-portraits",
);

function loadFixtureWebp(personKey, variant) {
  const size = variant.replace("w", "");
  const p = path.join(FIXTURE_PORTRAIT_ROOT, `${personKey}-${size}w.webp`);
  if (fs.existsSync(p)) return fs.readFileSync(p);
  return TINY_WEBP;
}

function portraitKey(politicianId, hash) {
  return `portraits/${politicianId}/${hash}`;
}

/** Never demote elevated roles on reseed; may elevate player → fixture admin. */
function mergeAccountRole(existingRole, desiredRole) {
  const rank = { player: 0, moderator: 1, admin: 2, owner: 3 };
  const e = rank[existingRole] ?? 0;
  const d = rank[desiredRole] ?? 0;
  return d >= e ? desiredRole : existingRole;
}

async function upsertAccount(sql, { username, email, role, hash }) {
  const existing = await sql`select id, role from accounts where username = ${username} limit 1`;
  if (existing[0]) {
    const nextRole = mergeAccountRole(existing[0].role, role);
    await sql`
      update accounts
      set email = ${email}, password_hash = ${hash}, email_verified = true, role = ${nextRole}, updated_at = now()
      where id = ${existing[0].id}
    `;
    return existing[0].id;
  }
  const rows = await sql`
    insert into accounts (username, email, email_verified, password_hash, role, created_at, updated_at)
    values (${username}, ${email}, true, ${hash}, ${role}, now(), now())
    returning id
  `;
  return rows[0].id;
}

async function upsertPolitician(sql, { slug, fullName, home, birth, gender, bio }) {
  const existing = await sql`select id from politicians where slug = ${slug} limit 1`;
  if (existing[0]) {
    await sql`
      update politicians
      set full_name = ${fullName}, home_constituency_id = ${home}, birth_date = ${birth},
          gender = ${gender}, bio = ${bio}, is_npc = false, activity_status = 'active'
      where id = ${existing[0].id}
    `;
    return existing[0].id;
  }
  const rows = await sql`
    insert into politicians (
      full_name, slug, is_npc, activity_status, birth_date, gender, bio,
      home_constituency_id, background_archetype
    ) values (
      ${fullName}, ${slug}, false, 'active', ${birth}, ${gender}, ${bio},
      ${home}, 'lawyer'
    ) returning id
  `;
  return rows[0].id;
}

async function ensureOwnership(sql, accountId, politicianId) {
  await sql`
    update account_ownership set released_at = now()
    where account_id = ${accountId} and released_at is null and politician_id <> ${politicianId}
  `;
  const existing = await sql`
    select id from account_ownership
    where account_id = ${accountId} and politician_id = ${politicianId} and released_at is null
    limit 1
  `;
  if (!existing[0]) {
    await sql`
      insert into account_ownership (account_id, politician_id)
      values (${accountId}, ${politicianId})
    `;
  }
}

async function ensureMembership(sql, politicianId, partyId, role, factionId) {
  const existing = await sql`
    select id from party_memberships
    where politician_id = ${politicianId} and party_id = ${partyId} and left_at is null
    limit 1
  `;
  if (existing[0]) {
    await sql`
      update party_memberships
      set role = ${role}, faction_id = ${factionId}
      where id = ${existing[0].id}
    `;
    return;
  }
  await sql`
    insert into party_memberships (politician_id, party_id, faction_id, role)
    values (${politicianId}, ${partyId}, ${factionId}, ${role})
  `;
}

async function setPositions(sql, politicianId, map) {
  for (const [issueId, position] of Object.entries(map)) {
    await sql`
      insert into politician_policy_positions (politician_id, issue_id, position)
      values (${politicianId}, ${issueId}, ${String(position)})
      on conflict (politician_id, issue_id)
      do update set position = excluded.position, updated_at = now()
    `;
  }
}

async function setPortraitState(sql, { politicianId, accountId, status, hashSuffix, personKey }) {
  const hash = createHash("sha256").update(`${politicianId}:${hashSuffix}:${STAMP}`).digest("hex").slice(0, 16);
  const key = portraitKey(politicianId, hash);
  const fixtureKey = personKey ?? ({ a: "ava", b: "bram", c: "cora" }[hashSuffix] ?? "ava");
  await sql`update politicians set portrait_key = ${key} where id = ${politicianId}`;
  await sql`
    update portrait_variants set is_active = false
    where politician_id = ${politicianId} and is_active = true
  `;
  for (const [variant, w] of [
    ["80w", 80],
    ["200w", 200],
    ["400w", 400],
  ]) {
    const bytes = loadFixtureWebp(fixtureKey, variant);
    const storageKey = `${key}/${variant}.webp`;
    await sql`
      insert into portrait_variants (
        politician_id, variant, storage_key, content_type, width_px, height_px,
        file_size_bytes, uploaded_by, moderation_status, is_active
      ) values (
        ${politicianId}, ${variant}, ${storageKey}, 'image/webp', ${w}, ${w},
        ${bytes.length}, ${accountId}, ${status}, true
      )
      on conflict (storage_key) do update set
        moderation_status = excluded.moderation_status,
        is_active = true,
        uploaded_by = excluded.uploaded_by,
        file_size_bytes = excluded.file_size_bytes
    `;
  }
  const assetDir = path.join(root, "storage", "portraits", politicianId, hash);
  try {
    fs.mkdirSync(assetDir, { recursive: true });
    for (const v of ["80w", "200w", "400w"]) {
      fs.writeFileSync(path.join(assetDir, `${v}.webp`), loadFixtureWebp(fixtureKey, v));
    }
  } catch {
    // storage dir optional in CI
  }
}

async function main() {
  const { host, dbName } = assertSafeDatabase(DATABASE_URL);
  const sql = postgres(DATABASE_URL, { max: 2 });
  const hash = await argon2.hash(PASS, { type: argon2.argon2id });

  console.log(
    JSON.stringify({
      stamp: STAMP,
      host,
      database: dbName,
      note: "Phase 6.1 populated fixtures — not for production",
    }),
  );

  const parties = await sql`select id, canon_id from parties where dissolved_at is null`;
  if (!parties.length) throw new Error("No parties seeded — run pnpm seed first");
  const byCanon = Object.fromEntries(parties.map((p) => [p.canon_id, p.id]));
  const labId = byCanon.PARTY_LAB ?? byCanon.LAB ?? parties[0].id;
  const libId = byCanon.PARTY_NU ?? byCanon.PARTY_CR ?? parties[1]?.id ?? labId;

  const factionsLab = await sql`select id, name from party_factions where party_id = ${labId} limit 4`;
  const factionsLib = await sql`select id, name from party_factions where party_id = ${libId} limit 4`;

  const fixtures = [
    {
      key: "a",
      role: "player",
      name: "Ava Meridian",
      slug: `p61-ava-${STAMP}`,
      partyId: labId,
      membershipRole: "leader",
      factionId: factionsLab[0]?.id ?? null,
      home: "C001",
      positions: {
        ISS_LABOR: 0.72,
        ISS_WELFARE: 0.55,
        ISS_OWNERSHIP: 0.4,
        ISS_TRADE: 0.1,
        ISS_HOUSING: 0.45,
        ISS_CLIMATE: 0.5,
        ISS_LIBERTY: 0.35,
        ISS_IMMIGRATION: 0.2,
        ISS_POLICING: -0.15,
        ISS_CONCORD: 0.25,
        ISS_VASKARA: 0.3,
        ISS_DEFENSE: 0.1,
        ISS_DECENT: 0.2,
        ISS_EXEC: -0.35,
        ISS_REFORM: 0.4,
        ISS_COURTS: 0.35,
      },
      portrait: "approved",
    },
    {
      key: "b",
      role: "player",
      name: "Bram Holt",
      slug: `p61-bram-${STAMP}`,
      partyId: libId,
      membershipRole: "member",
      factionId: factionsLib[0]?.id ?? null,
      home: "C002",
      // Incomplete platform — only a few issues
      positions: { ISS_LABOR: -0.4, ISS_WELFARE: -0.25, ISS_EXEC: 0.55 },
      portrait: "pending",
    },
    {
      key: "c",
      role: "player",
      name: "Cora Veld",
      slug: `p61-cora-${STAMP}`,
      partyId: labId,
      membershipRole: "whip",
      factionId: factionsLab[1]?.id ?? factionsLab[0]?.id ?? null,
      home: "C003",
      positions: {
        ISS_LABOR: 0.5,
        ISS_WELFARE: 0.6,
        ISS_LIBERTY: 0.45,
        ISS_IMMIGRATION: 0.3,
        ISS_POLICING: -0.25,
      },
      portrait: "rejected",
    },
    {
      key: "admin",
      role: "admin",
      name: "Dana Admin",
      slug: `p61-admin-${STAMP}`,
      partyId: labId,
      membershipRole: "member",
      factionId: null,
      home: "C004",
      positions: {},
      portrait: null,
    },
  ];

  const created = {};
  for (const f of fixtures) {
    const username = `qa61_${f.key}_${STAMP}`;
    const email = `${username}@example.test`;
    const accountId = await upsertAccount(sql, {
      username,
      email,
      role: f.role,
      hash,
    });
    const politicianId = await upsertPolitician(sql, {
      slug: f.slug,
      fullName: f.name,
      home: f.home,
      birth: "1975-01-01",
      gender: "female",
      bio: `Phase 6.1 fixture politician (${f.key}).`,
    });
    await ensureOwnership(sql, accountId, politicianId);
    await ensureMembership(sql, politicianId, f.partyId, f.membershipRole, f.factionId);
    if (Object.keys(f.positions).length) await setPositions(sql, politicianId, f.positions);
    if (f.portrait) {
      await setPortraitState(sql, {
        politicianId,
        accountId,
        status: f.portrait,
        hashSuffix: f.key,
      });
    }
    created[f.key] = { accountId, politicianId, username, email, slug: f.slug };
  }

  // Caucus platforms (organizational)
  if (factionsLab[0]) {
    for (const [issueId, position] of Object.entries({
      ISS_LABOR: 0.65,
      ISS_WELFARE: 0.7,
      ISS_EXEC: -0.4,
    })) {
      await sql`
        insert into faction_platform_positions (faction_id, issue_id, position, summary)
        values (${factionsLab[0].id}, ${issueId}, ${String(position)}, 'Fixture caucus plank')
        on conflict (faction_id, issue_id)
        do update set position = excluded.position, updated_at = now()
      `;
    }
  }

  // Contested election + candidates + windows (required for /campaign/[id])
  let electionId;
  const openEl = await sql`
    select id from elections
    where status in ('upcoming','open','campaign') and constituency_id = 'C001'
    limit 1
  `;
  if (openEl[0]) {
    electionId = openEl[0].id;
  } else {
    const ins = await sql`
      insert into elections (election_type, constituency_id, scheduled_at, status, sim_seed)
      values ('assembly', 'C001', now() + interval '14 days', 'campaign', 61001)
      returning id
    `;
    electionId = ins[0].id;
  }
  const winExists = await sql`
    select election_id from election_windows where election_id = ${electionId} limit 1
  `;
  if (!winExists[0]) {
    await sql`
      insert into election_windows (
        election_id,
        filing_opens_at, filing_closes_at,
        campaign_opens_at, campaign_closes_at,
        voting_opens_at, voting_closes_at,
        title, seats
      ) values (
        ${electionId},
        now() - interval '21 days', now() - interval '14 days',
        now() - interval '14 days', now() + interval '7 days',
        now() + interval '7 days', now() + interval '10 days',
        ${`Phase 6.2 fixture race (${STAMP})`},
        1
      )
    `;
  }
  const electorateExists = await sql`
    select election_id from election_electorates where election_id = ${electionId} limit 1
  `;
  if (!electorateExists[0]) {
    await sql`
      insert into election_electorates (election_id, constituency_id, hidden_state)
      values (
        ${electionId},
        'C001',
        ${sql.json({ seed: 61001, salience: 0.55, support: {} })}
      )
    `;
  }
  for (const key of ["a", "b"]) {
    const polId = created[key].politicianId;
    const partyId = fixtures.find((f) => f.key === key).partyId;
    const exists = await sql`
      select id from candidacies
      where election_id = ${electionId} and politician_id = ${polId} and withdrew_at is null
      limit 1
    `;
    if (!exists[0]) {
      await sql`
        insert into candidacies (election_id, politician_id, party_id)
        values (${electionId}, ${polId}, ${partyId})
      `;
    }
  }

  // Legislation + votes
  const billCode = `P61-${STAMP.slice(0, 8)}`;
  let billId;
  const existingBill = await sql`select id from bills where short_code = ${billCode} limit 1`;
  if (existingBill[0]) {
    billId = existingBill[0].id;
  } else {
    const bill = await sql`
      insert into bills (
        title, short_code, summary, body, introduced_by, status, provisions,
        vote_opens_at, vote_closes_at
      ) values (
        'Phase 6.1 Housing Supply Act',
        ${billCode},
        'Fixture legislation for acceptance testing.',
        'Narrative body only.',
        ${created.a.politicianId},
        'floor',
        ${sql.json([])},
        now() - interval '1 day',
        now() + interval '7 days'
      ) returning id
    `;
    billId = bill[0].id;
  }
  for (const [key, vote] of [
    ["a", "yes"],
    ["b", "no"],
    ["c", "abstain"],
  ]) {
    await sql`
      insert into bill_votes (bill_id, politician_id, vote, round)
      values (${billId}, ${created[key].politicianId}, ${vote}, 1)
      on conflict (bill_id, politician_id, round)
      do update set vote = excluded.vote, voted_at = now()
    `;
  }

  // Messages, endorsements, alliances (delete+reinsert for idempotent stamp runs)
  await sql`
    delete from messages
    where subject = ${`Coalition feelers ${STAMP}`}
       or (sender_id = ${created.a.politicianId} and recipient_id = ${created.b.politicianId}
           and subject like 'Coalition feelers%')
  `;
  await sql`
    insert into messages (sender_id, recipient_id, subject, body, channel)
    values (
      ${created.a.politicianId},
      ${created.b.politicianId},
      ${`Coalition feelers ${STAMP}`},
      'Fixture IC message for Phase 6.1 QA.',
      'ic'
    )
  `;
  await sql`
    delete from political_endorsements
    where from_politician_id = ${created.c.politicianId}
      and to_politician_id = ${created.a.politicianId}
      and withdrawn_at is null
  `;
  await sql`
    insert into political_endorsements (from_politician_id, to_politician_id, statement)
    values (${created.c.politicianId}, ${created.a.politicianId}, 'Fixture endorsement')
  `;
  await sql`
    delete from political_alliances
    where politician_a_id = ${created.a.politicianId}
      and politician_b_id = ${created.c.politicianId}
      and ended_at is null
  `;
  await sql`
    insert into political_alliances (politician_a_id, politician_b_id, label)
    values (${created.a.politicianId}, ${created.c.politicianId}, 'Housing caucus working alliance')
  `;

  // Ensure ideology penalties default disabled in metadata
  await sql`
    update world_state
    set metadata = coalesce(metadata, '{}'::jsonb) || ${sql.json({
      phase61QaStamp: STAMP,
      phase61Fixtures: true,
      registrationMode: "open",
      personalIdeologyChangePenaltyEnabled: false,
      partyPlatformChangePenaltyEnabled: false,
    })}
  `;

  const summary = {
    ok: true,
    stamp: STAMP,
    password: PASS,
    database: dbName,
    accounts: Object.fromEntries(
      Object.entries(created).map(([k, v]) => [k, { email: v.email, username: v.username, slug: v.slug }]),
    ),
    electionId,
    billCode,
    next: "pnpm qa:phase61-acceptance",
  };
  console.log(JSON.stringify(summary, null, 2));
  await sql.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
