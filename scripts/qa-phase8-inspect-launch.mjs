import postgres from "postgres";

const url =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase8_launch";
const u = new URL(url);
if (!["127.0.0.1", "localhost"].includes(u.hostname)) throw new Error("Refuse non-local");
console.log("target", u.pathname.slice(1));

const sql = postgres(url, { max: 1 });
try {
  const w = await sql`
    select id,
      metadata->>'officialStartedAt' as started,
      metadata->>'paused' as paused,
      metadata->>'lifecycleStatus' as lifecycle
    from world_state limit 1
  `;
  const pols = await sql`select count(*)::int as c from politicians`;
  const parties = await sql`select count(*)::int as c from parties`;
  const seats = await sql`select count(*)::int as c from assembly_seats`;
  console.log(
    JSON.stringify(
      {
        world: w[0] ?? null,
        politicians: pols[0]?.c,
        parties: parties[0]?.c,
        assembly_seats: seats[0]?.c,
      },
      null,
      2,
    ),
  );
} finally {
  await sql.end({ timeout: 5 });
}
