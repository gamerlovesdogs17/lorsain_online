import postgres from "postgres";
const sql = postgres(process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain", {
  max: 1,
});
const rows = await sql`
  select p.full_name, p.slug, p.portrait_key, v.variant, v.moderation_status, v.is_active
  from politicians p
  left join portrait_variants v on v.politician_id = p.id and v.is_active = true
  where p.full_name like 'Alice %'
  order by p.created_at desc
  limit 8
`;
console.log(JSON.stringify(rows, null, 2));
await sql.end({ timeout: 1 });
