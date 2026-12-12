import postgres from "postgres";
const s = postgres(process.env.DATABASE_URL, { max: 1 });
const r = await s`
  select e.id, ew.seats, e.constituency_id, e.status, e.result_summary
  from elections e
  join election_windows ew on ew.election_id = e.id
  order by e.scheduled_at desc nulls last
  limit 5
`;
console.log(JSON.stringify(r, null, 2));
await s.end();
