import postgres from "postgres";
import { randomUUID } from "node:crypto";

const sql = postgres("postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase10", { max: 1 });

const camp = await sql`
  select e.id as election_id, c.politician_id, e.status
  from candidacies c
  join elections e on e.id = c.election_id
  join politicians p on p.id = c.politician_id
  where p.slug = 'p10-cora-p10auth'
  limit 1
`;
if (!camp[0]) {
  console.error("no candidacy");
  process.exit(1);
}
const { election_id, politician_id } = camp[0];
console.log("election", election_id, "status", camp[0].status);

const win = await sql`select election_id from election_windows where election_id = ${election_id}`;
if (!win[0]) {
  await sql`
    insert into election_windows (
      election_id, filing_opens_at, filing_closes_at,
      campaign_opens_at, campaign_closes_at,
      voting_opens_at, voting_closes_at, title, seats
    ) values (
      ${election_id},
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
  console.log("inserted election_windows");
}

const elec = await sql`select election_id from election_electorates where election_id = ${election_id}`;
if (!elec[0]) {
  await sql`
    insert into election_electorates (election_id, constituency_id, hidden_state)
    values (${election_id}, 'C003', ${sql.json({ seed: 100310, salience: 0.55, support: {} })})
  `;
  console.log("inserted electorate");
}

const res = await sql`
  select id from campaign_resources
  where election_id = ${election_id} and politician_id = ${politician_id}
`;
if (!res[0]) {
  await sql`
    insert into campaign_resources (id, election_id, politician_id, funds, volunteers)
    values (${randomUUID()}, ${election_id}, ${politician_id}, 12.5, 4)
  `;
  console.log("inserted campaign_resources");
}

await sql`update elections set status = 'campaign' where id = ${election_id}`;
console.log("ok", election_id);
await sql.end();
