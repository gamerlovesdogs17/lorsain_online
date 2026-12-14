import postgres from "postgres";

const sql = postgres("postgres://lorsain:lorsain@127.0.0.1:54329/postgres", { max: 1 });
const rows = await sql`select 1 as ok from pg_database where datname = 'lorsain_phase10'`;
if (!rows.length) {
  await sql.unsafe("CREATE DATABASE lorsain_phase10");
  console.log("created lorsain_phase10");
} else {
  console.log("exists lorsain_phase10");
}
await sql.end();
