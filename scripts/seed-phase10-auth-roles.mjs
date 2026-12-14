#!/usr/bin/env node
/**
 * Phase 10 authenticated role fixtures (isolated DB only).
 */
import argon2 from "argon2";
import postgres from "postgres";
import { randomUUID } from "node:crypto";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase10";
const PASS = process.env.QA_PASSWORD ?? "Phase10-Auth-pass-32chars!!";
const STAMP = "p10auth";

function assertLocal(url) {
  const u = new URL(url);
  if (!["127.0.0.1", "localhost", "::1"].includes(u.hostname)) {
    throw new Error("Refusing non-local DATABASE_URL");
  }
  const db = u.pathname.replace(/^\//, "");
  if (db.includes("prod") || db === "lorsain") {
    throw new Error(`Refusing DB ${db} — use lorsain_phase10`);
  }
}

async function main() {
  assertLocal(DATABASE_URL);
  const sql = postgres(DATABASE_URL, { max: 2 });
  const hash = await argon2.hash(PASS, { type: argon2.argon2id });

  const president = await sql`
    select politician_id from office_holders oh
    join offices o on o.id = oh.office_id
    where o.office_type = 'president' and oh.vacated_at is null
    limit 1
  `;
  const appointedBy = president[0]?.politician_id ?? null;

  const roles = [
    { key: "a", email: `p10-a-${STAMP}@example.local`, user: "p10_unelected", name: "Aria Quill", slug: `p10-aria-${STAMP}`, home: "C012", party: "PARTY_LAB", office: null },
    { key: "b", email: `p10-b-${STAMP}@example.local`, user: "p10_member", name: "Bram Holt", slug: `p10-bram-${STAMP}`, home: "C008", party: "PARTY_NU", office: null },
    { key: "c", email: `p10-c-${STAMP}@example.local`, user: "p10_candidate", name: "Cora Venn", slug: `p10-cora-${STAMP}`, home: "C003", party: "PARTY_CR", office: "candidate" },
    { key: "d", email: `p10-d-${STAMP}@example.local`, user: "p10_assembly", name: "Dane Merrow", slug: `p10-dane-${STAMP}`, home: "C001", party: "PARTY_LAB", office: "assembly" },
    { key: "e", email: `p10-e-${STAMP}@example.local`, user: "p10_leader", name: "Elena Pryce", slug: `p10-elena-${STAMP}`, home: "C005", party: "PARTY_GRN", office: null },
    { key: "f", email: `p10-f-${STAMP}@example.local`, user: "p10_minister", name: "Felix Ard", slug: `p10-felix-${STAMP}`, home: "C002", party: "PARTY_LAB", office: "minister_finance" },
    { key: "g", email: `p10-g-${STAMP}@example.local`, user: "p10_presview", name: "Gwen Orlan", slug: `p10-gwen-${STAMP}`, home: "C001", party: "PARTY_LAB", office: null },
  ];

  const created = [];
  for (const r of roles) {
    let accountId;
    const acc = await sql`select id from accounts where email = ${r.email} limit 1`;
    if (acc[0]) accountId = acc[0].id;
    else {
      accountId = randomUUID();
      await sql`
        insert into accounts (id, email, username, password_hash, email_verified, role)
        values (${accountId}, ${r.email}, ${r.user}, ${hash}, true, 'player')
      `;
    }

    let politicianId;
    const pol = await sql`select id from politicians where slug = ${r.slug} limit 1`;
    if (pol[0]) politicianId = pol[0].id;
    else {
      politicianId = randomUUID();
      await sql`
        insert into politicians (
          id, full_name, slug, is_npc, activity_status, home_constituency_id
        ) values (
          ${politicianId}, ${r.name}, ${r.slug}, false, 'active', ${r.home}
        )
      `;
    }

    const own = await sql`
      select id from account_ownership
      where account_id = ${accountId} and politician_id = ${politicianId} and released_at is null
      limit 1
    `;
    if (!own[0]) {
      await sql`
        insert into account_ownership (id, account_id, politician_id, acquired_at)
        values (${randomUUID()}, ${accountId}, ${politicianId}, now())
      `;
    }

    const party = await sql`select id from parties where canon_id = ${r.party} limit 1`;
    if (party[0]) {
      const mem = await sql`
        select id from party_memberships
        where politician_id = ${politicianId} and left_at is null limit 1
      `;
      if (!mem[0]) {
        await sql`
          insert into party_memberships (id, party_id, politician_id, role, joined_at)
          values (${randomUUID()}, ${party[0].id}, ${politicianId}, 'member', now())
        `;
      }
    }

    if (r.office === "assembly") {
      const seat = await sql`
        select id, party_id from assembly_seats
        where vacated_at is null
        order by seat_index
        limit 1
      `;
      if (seat[0]) {
        await sql`
          update assembly_seats
          set politician_id = ${politicianId},
              party_id = ${party[0]?.id ?? seat[0].party_id},
              assumed_at = now(),
              updated_at = now()
          where id = ${seat[0].id}
        `;
      }
    }

    if (r.office === "minister_finance" && appointedBy) {
      await sql`
        update cabinet_appointments
        set vacated_at = now(), vacation_reason = 'fixture_replace'
        where portfolio_id = 'finance' and vacated_at is null
      `;
      await sql`
        insert into cabinet_appointments (id, portfolio_id, politician_id, appointed_by, assumed_at)
        values (${randomUUID()}, 'finance', ${politicianId}, ${appointedBy}, now())
      `;
    }

    created.push({
      key: r.key,
      email: r.email,
      username: r.user,
      slug: r.slug,
      politicianId,
      officeFixture: r.office,
    });
  }

  const c = created.find((x) => x.key === "c");
  if (c) {
    let el = await sql`
      select e.id
      from elections e
      join election_windows ew on ew.election_id = e.id
      where e.status in ('open','filing','campaign','scheduled','upcoming')
         or e.constituency_id = 'C003'
      order by e.scheduled_at nulls last
      limit 1
    `;
    if (!el[0]) {
      // Create a campaign-stage contest with full windows for desk evidence
      const eid = randomUUID();
      await sql`
        insert into elections (
          id, election_type, constituency_id, scheduled_at, status, sim_seed
        ) values (
          ${eid}, 'assembly_stv', 'C003', now() + interval '30 days', 'campaign', 100310
        )
      `;
      await sql`
        insert into election_windows (
          election_id, filing_opens_at, filing_closes_at,
          campaign_opens_at, campaign_closes_at,
          voting_opens_at, voting_closes_at, title, seats
        ) values (
          ${eid},
          now() - interval '14 days',
          now() - interval '7 days',
          now() - interval '6 days',
          now() + interval '20 days',
          now() + interval '21 days',
          now() + interval '28 days',
          'Phase10 auth — C003 Darsen–Varella',
          1
        )
      `;
      await sql`
        insert into election_electorates (election_id, constituency_id, hidden_state)
        values (
          ${eid},
          'C003',
          ${sql.json({ seed: 100310, salience: 0.55, support: {} })}
        )
        on conflict do nothing
      `;
      el = [{ id: eid }];
    } else {
      const win = await sql`select election_id from election_windows where election_id = ${el[0].id} limit 1`;
      if (!win[0]) {
        await sql`
          insert into election_windows (
            election_id, filing_opens_at, filing_closes_at,
            campaign_opens_at, campaign_closes_at,
            voting_opens_at, voting_closes_at, title, seats
          ) values (
            ${el[0].id},
            now() - interval '14 days',
            now() - interval '7 days',
            now() - interval '6 days',
            now() + interval '20 days',
            now() + interval '21 days',
            now() + interval '28 days',
            'Phase10 auth — repaired windows',
            1
          )
        `;
      }
    }
    const existing = await sql`
      select id from candidacies
      where election_id = ${el[0].id} and politician_id = ${c.politicianId}
      limit 1
    `;
    if (!existing[0]) {
      await sql`
        insert into candidacies (id, election_id, politician_id, declared_at)
        values (${randomUUID()}, ${el[0].id}, ${c.politicianId}, now())
      `;
    }
    const res = await sql`
      select id from campaign_resources
      where election_id = ${el[0].id} and politician_id = ${c.politicianId}
      limit 1
    `;
    if (!res[0]) {
      await sql`
        insert into campaign_resources (id, election_id, politician_id, funds, volunteers)
        values (${randomUUID()}, ${el[0].id}, ${c.politicianId}, 12.5, 4)
      `;
    }
    created.find((x) => x.key === "c").electionId = el[0].id;
  }

  await sql.end();
  console.log(
    JSON.stringify(
      {
        ok: true,
        password: PASS,
        accounts: created,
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
