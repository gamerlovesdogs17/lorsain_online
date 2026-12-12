import postgres from "postgres";
const sql = postgres("postgres://lorsain:lorsain@127.0.0.1:54329/lorsain", { max: 2 });
const el = await sql`
  select e.id, e.status, e.sim_seed, w.seats, w.voting_closes_at, w.title
  from elections e
  join election_windows w on w.election_id = e.id
  where w.title like 'Two-human%'
  order by w.filing_opens_at desc
  limit 3
`;
console.log(JSON.stringify(el, null, 2));
for (const e of el) {
  const c = await sql`select politician_id from candidacies where election_id = ${e.id} and withdrew_at is null`;
  const hs = await sql`select hidden_state from election_electorates where election_id = ${e.id}`;
  const support = hs[0]?.hidden_state?.support ?? {};
  const vals = Object.values(support);
  console.log({
    id: e.id.slice(0, 8),
    seats: e.seats,
    cands: c.length,
    supportKeys: Object.keys(support).length,
    supportSum: vals.reduce((a, b) => a + Number(b), 0),
    hasNaN: vals.some((v) => Number.isNaN(Number(v))),
    sample: vals.slice(0, 3),
  });
}
await sql.end();
