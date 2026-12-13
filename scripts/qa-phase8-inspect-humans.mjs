import postgres from "postgres";
const url =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase8_launch";
const sql = postgres(url, { max: 1 });
const h = await sql`select count(*)::int as c from politicians where is_npc = false`;
const sample = await sql`
  select id, full_name, is_npc from politicians where is_npc = false limit 3
`;
console.log(JSON.stringify({ humans: h[0]?.c, sample }, null, 2));
await sql.end({ timeout: 5 });
