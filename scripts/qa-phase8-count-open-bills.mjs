import postgres from "postgres";
const url =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase8_launch";
const sql = postgres(url, { max: 1 });
const open = await sql`
  select count(*)::int as c from bills
  where status not in ('enacted','failed','withdrawn')
`;
console.log(JSON.stringify(open[0]));
await sql.end({ timeout: 5 });
