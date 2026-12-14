import postgres from "postgres";

const sql = postgres("postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase10", { max: 1 });

const users = await sql`
  select a.email, p.full_name, p.id as politician_id, p.slug
  from accounts a
  join account_ownership ao on ao.account_id = a.id and ao.released_at is null
  join politicians p on p.id = ao.politician_id
  where a.email like ${"%p10auth%"}
  order by a.email
`;
console.log("accounts", JSON.stringify(users, null, 2));

const camps = await sql`
  select c.id, e.status as election_status, e.constituency_id, p.full_name, p.slug
  from candidacies c
  join elections e on e.id = c.election_id
  join politicians p on p.id = c.politician_id
  where p.slug like ${"%p10auth%"}
  order by c.declared_at desc
`;
console.log("candidacies", JSON.stringify(camps, null, 2));

const resources = await sql`
  select cr.*
  from campaign_resources cr
  join candidacies c on c.id = cr.candidacy_id
  join politicians p on p.id = c.politician_id
  where p.slug like ${"%p10auth%"}
`;
console.log("campaign_resources", JSON.stringify(resources, null, 2));

const pv = await sql`
  select moderation_status, count(*)::int as n
  from portrait_variants
  group by moderation_status
`;
console.log("portrait_variants", pv);

const atlas = await sql`
  select count(*)::int as politicians_with_approved_portrait
  from politicians p
  where p.portrait_key is not null
    and exists (
      select 1 from portrait_variants v
      where v.politician_id = p.id and v.moderation_status = 'approved'
    )
`;
console.log("atlas_coverage", atlas[0]);

await sql.end();
