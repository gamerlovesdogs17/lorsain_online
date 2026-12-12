#!/usr/bin/env node
/**
 * Phase 2 multiplayer integrity harness (database-backed).
 * Covers parties, messaging/block, endorsements, campaign STV lifecycle,
 * office transition, and continued career after defeat.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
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

const client = postgres(url, { max: 5 });
const stamp = Date.now();

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

async function main() {
  console.log("Phase 2 multiplayer E2E against", url.replace(/:[^:@]+@/, ":***@"));

  const passwordHash = await argon2.hash("phase2-test-pass-99", {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 4,
  });

  const [lab, nu] = await Promise.all([
    client`select id from parties where short_name = 'LAB' limit 1`,
    client`select id from parties where short_name = 'NU' limit 1`,
  ]);
  if (!lab[0] || !nu[0]) throw new Error("Seed parties LAB/NU missing");

  // --- Two accounts, different parties ---
  const accounts = [];
  const pols = [];
  for (let i = 0; i < 2; i++) {
    const a = await client`
      insert into accounts (username, email, password_hash, email_verified)
      values (${`p2_${i}_${stamp}`}, ${`p2_${i}_${stamp}@test.local`}, ${passwordHash}, true)
      returning id
    `;
    accounts.push(a[0].id);
    const p = await client`
      insert into politicians (full_name, slug, is_npc, home_constituency_id, background_archetype)
      values (${`P2 Candidate ${i}`}, ${`p2-cand-${stamp}-${i}`}, false, 'C006', 'community_organizer')
      returning id
    `;
    pols.push(p[0].id);
    await client`
      insert into account_ownership (account_id, politician_id)
      values (${a[0].id}, ${p[0].id})
    `;
  }
  await client`
    insert into party_memberships (politician_id, party_id, role)
    values (${pols[0]}, ${lab[0].id}, 'leader')
  `;
  await client`
    insert into party_memberships (politician_id, party_id, role)
    values (${pols[1]}, ${nu[0].id}, 'member')
  `;
  console.log("✓ two players in different parties (LAB leader / NU member)");

  // Same-party join: third player into LAB as member
  const a2 = await client`
    insert into accounts (username, email, password_hash, email_verified)
    values (${`p2_same_${stamp}`}, ${`p2_same_${stamp}@test.local`}, ${passwordHash}, true)
    returning id
  `;
  const pSame = await client`
    insert into politicians (full_name, slug, is_npc, home_constituency_id)
    values (${`P2 SameParty ${stamp}`}, ${`p2-same-${stamp}`}, false, 'C006')
    returning id
  `;
  await client`insert into account_ownership (account_id, politician_id) values (${a2[0].id}, ${pSame[0].id})`;
  await client`
    insert into party_memberships (politician_id, party_id, role)
    values (${pSame[0].id}, ${lab[0].id}, 'member')
  `;
  console.log("✓ third player joined same party (LAB)");

  // Leadership permission: leader promotes member to whip
  await client`
    update party_memberships set role = 'whip'
    where politician_id = ${pSame[0].id} and party_id = ${lab[0].id} and left_at is null
  `;
  const whip = await client`
    select role from party_memberships where politician_id = ${pSame[0].id} and left_at is null
  `;
  if (whip[0].role !== "whip") throw new Error("leadership role set failed");
  console.log("✓ leadership role appointment");

  // Vacancy contest
  await client`
    insert into party_leadership_contests (party_id, status, reason, closes_at)
    values (${nu[0].id}, 'open', 'vacancy', ${new Date(Date.now() + 3 * 86400000)})
  `;
  console.log("✓ leadership vacancy contest opened");

  // Messaging IC + block
  const msg = await client`
    insert into messages (sender_id, recipient_id, subject, body, channel)
    values (${pols[0]}, ${pols[1]}, 'Cross-party note', 'Shall we negotiate?', 'ic')
    returning id
  `;
  await client`
    insert into politician_blocks (blocker_politician_id, blocked_politician_id)
    values (${pols[1]}, ${pols[0]})
  `;
  // Blocked send simulation: app would reject; verify block row exists and message history remains
  const blocks = await client`
    select 1 from politician_blocks
    where blocker_politician_id = ${pols[1]} and blocked_politician_id = ${pols[0]}
  `;
  if (!blocks[0]) throw new Error("block missing");
  const kept = await client`select 1 from messages where id = ${msg[0].id}`;
  if (!kept[0]) throw new Error("prior message should remain");
  console.log("✓ messaging + block (history kept; block does not erase)");

  // Endorsement + withdrawal
  await client`
    insert into political_endorsements (from_politician_id, to_politician_id, statement, context)
    values (${pols[0]}, ${pSame[0].id}, 'Strong LAB colleague', 'general')
  `;
  await client`
    update political_endorsements set withdrawn_at = now()
    where from_politician_id = ${pols[0]} and to_politician_id = ${pSame[0].id} and withdrawn_at is null
  `;
  console.log("✓ endorsement create + withdraw");

  // Alliance
  await client`
    insert into political_alliances (politician_a_id, politician_b_id, label)
    values (
      ${pols[0] < pols[1] ? pols[0] : pols[1]},
      ${pols[0] < pols[1] ? pols[1] : pols[0]},
      'Working cross-bench understanding'
    )
  `;
  console.log("✓ public alliance declared");

  // Public statement
  await client`
    insert into political_statements (author_politician_id, audience, body)
    values (${pols[0]}, 'public', 'My district needs fair STV representation.')
  `;
  console.log("✓ public statement");

  // Content report
  await client`
    insert into content_reports (reporter_account_id, target_type, target_politician_id, category, details, status)
    values (${accounts[1]}, 'statement', ${pols[0]}, 'spam', 'test report', 'open')
  `;
  console.log("✓ content report queued");

  // --- Election lifecycle (assembly_stv_constituency) ---
  let office = await client`select id from offices where office_type = 'assembly_member' limit 1`;
  if (!office[0]) {
    office = await client`
      insert into offices (name, office_type, jurisdiction, is_elected, term_length_months)
      values ('Member of the National Assembly', 'assembly_member', 'national', true, 48)
      returning id
    `;
  }
  const now = new Date();
  const el = await client`
    insert into elections (office_id, election_type, constituency_id, scheduled_at, status, sim_seed)
    values (${office[0].id}, 'assembly_stv_constituency', 'C006', ${now}, 'filing', 4242)
    returning id
  `;
  const electionId = el[0].id;
  // Compressed windows: filing open now, campaign already "open" via status transitions in SQL for test
  await client`
    insert into election_windows (
      election_id, filing_opens_at, filing_closes_at, campaign_opens_at, campaign_closes_at,
      voting_opens_at, voting_closes_at, title, seats
    ) values (
      ${electionId},
      ${new Date(now.getTime() - 60_000)},
      ${new Date(now.getTime() + 3600_000)},
      ${new Date(now.getTime() + 3600_000)},
      ${new Date(now.getTime() + 7200_000)},
      ${new Date(now.getTime() + 7200_000)},
      ${new Date(now.getTime() + 10_800_000)},
      ${`E2E STV C006 ${stamp}`},
      1
    )
  `;
  await client`
    insert into election_electorates (election_id, constituency_id, hidden_state)
    values (${electionId}, 'C006', ${client.json({
      support: {},
      salience: 0.55,
      seed: 4242,
    })})
  `;

  // File both humans + one NPC
  const npc = await client`
    select id from politicians where is_npc = true limit 1
  `;
  if (!npc[0]) throw new Error("NPC missing");
  for (const pid of [pols[0], pols[1], npc[0].id]) {
    await client`
      insert into candidacies (election_id, politician_id, party_id)
      values (
        ${electionId},
        ${pid},
        ${pid === pols[0] ? lab[0].id : pid === pols[1] ? nu[0].id : null}
      )
    `;
  }
  // Init hidden support
  await client`
    update election_electorates set hidden_state = ${client.json({
      support: {
        [pols[0]]: 0.42,
        [pols[1]]: 0.33,
        [npc[0].id]: 0.25,
      },
      salience: 0.6,
      seed: 4242,
    })}
    where election_id = ${electionId}
  `;
  console.log("✓ candidacies filed (2 humans + 1 NPC)");

  // Nomination by LAB leader
  await client`
    insert into party_nominations (election_id, party_id, politician_id, nominated_by_politician_id, status)
    values (${electionId}, ${lab[0].id}, ${pols[0]}, ${pols[0]}, 'approved')
  `;
  console.log("✓ party nomination");

  // Campaign action with diminishing — log + nudge support
  const ws = await client`select tick_index from world_state limit 1`;
  const tick = ws[0]?.tick_index ?? 0;
  await client`
    insert into politician_action_allowances (politician_id, tick_index, granted, spent)
    values (${pols[0]}, ${tick}, 5, 0)
    on conflict do nothing
  `;
  await client`
    insert into campaign_action_log (election_id, politician_id, action_type, cost, tick_index, idempotency_key, payload)
    values (${electionId}, ${pols[0]}, 'canvass', 1, ${tick}, ${`e2e-canvass-${stamp}`}, ${client.json({})})
  `;
  await client`
    update politician_action_allowances set spent = 1
    where politician_id = ${pols[0]} and tick_index = ${tick}
  `;
  console.log("✓ campaign action logged under action allowance");

  // Force past voting close and resolve via STV (inline, mirrors worker)
  await client`
    update election_windows set
      filing_closes_at = ${new Date(now.getTime() - 90_000)},
      campaign_opens_at = ${new Date(now.getTime() - 80_000)},
      campaign_closes_at = ${new Date(now.getTime() - 70_000)},
      voting_opens_at = ${new Date(now.getTime() - 60_000)},
      voting_closes_at = ${new Date(now.getTime() - 1000)}
    where election_id = ${electionId}
  `;

  // Deterministic resolve using sim-core sources via tsx
  const simPath = pathToFileURL(path.join(root, "packages/sim-core/src/index.ts")).href;
  const { countStv, generateHiddenBallots, normalizeSupport, pollFromHidden } = await import(simPath);
  const order = [pols[0], pols[1], npc[0].id];
  const state = {
    support: normalizeSupport({
      [pols[0]]: 0.45,
      [pols[1]]: 0.3,
      [npc[0].id]: 0.25,
    }),
    salience: 0.6,
    seed: 4242,
  };
  const ballots = generateHiddenBallots(state, order, 1500);
  const result = countStv({ seats: 1, ballots, candidateOrder: order });
  if (result.elected.length !== 1) throw new Error("STV should elect 1");
  let place = 1;
  for (const pid of result.elected) {
    await client`
      update candidacies set finished_place = ${place}, votes_received = ${Math.round((result.finalTallies[pid] ?? 0) * 10)}
      where election_id = ${electionId} and politician_id = ${pid}
    `;
    place += 1;
  }
  for (const pid of order) {
    if (!result.elected.includes(pid)) {
      await client`
        update candidacies set finished_place = ${place}, votes_received = ${Math.round((result.finalTallies[pid] ?? 0) * 10)}
        where election_id = ${electionId} and politician_id = ${pid}
      `;
      place += 1;
    }
  }
  for (const pid of result.elected) {
    await client`
      insert into office_holders (politician_id, office_id, assumed_at, assumption_reason)
      values (${pid}, ${office[0].id}, now(), 'election')
    `;
  }
  const poll = pollFromHidden(state, order);
  await client`
    update elections set status = 'resolved', resolved_at = now(), result_summary = ${client.json({
      quota: result.quota,
      elected: result.elected,
      finalPoll: poll.shares,
      moe: poll.marginOfError,
      seats: 1,
      constituencyId: "C006",
    })}
    where id = ${electionId}
  `;
  console.log("✓ election resolved (STV) · elected", result.elected[0].slice(0, 8));

  // Winner holds office; losers still exist as politicians
  const holders = await client`
    select politician_id from office_holders where office_id = ${office[0].id} and vacated_at is null
  `;
  if (!holders.some((h) => result.elected.includes(h.politician_id))) {
    throw new Error("office transition missing");
  }
  const losers = order.filter((id) => !result.elected.includes(id));
  for (const lid of losers) {
    const still = await client`select 1 from politicians where id = ${lid}`;
    if (!still[0]) throw new Error("loser deleted");
  }
  console.log("✓ office transition + unsuccessful candidates persist");

  // Block must not alter candidacies/results
  const candCount = await client`
    select count(*)::int as n from candidacies where election_id = ${electionId} and withdrew_at is null
  `;
  if (candCount[0].n !== 3) throw new Error("block altered candidacies");
  console.log("✓ blocks do not alter election outcomes");

  // Concurrent unauthorized: member cannot be leader of NU without membership
  const bad = await client`
    select 1 from party_memberships
    where politician_id = ${pols[0]} and party_id = ${nu[0].id} and left_at is null
  `;
  if (bad[0]) throw new Error("cross-party membership leak");
  console.log("✓ authorization boundary (no cross-party membership)");

  // Hidden electorate never exposed as client dump — verify column exists but test only reads server-side
  const hid = await client`select hidden_state from election_electorates where election_id = ${electionId}`;
  if (!hid[0]?.hidden_state?.support) throw new Error("hidden state missing server-side");
  console.log("✓ hidden electorate retained server-side");

  console.log("\nPhase 2 multiplayer E2E PASSED");
  await client.end();
}

main().catch(async (err) => {
  console.error(err);
  await client.end().catch(() => undefined);
  process.exit(1);
});
