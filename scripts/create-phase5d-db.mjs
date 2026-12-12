import postgres from "postgres";

const adminUrl = process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain";
const sql = postgres(adminUrl, { max: 1 });
try {
  await sql`select 1`;
  try {
    await sql.unsafe("CREATE DATABASE lorsain_phase5d");
    console.log("created lorsain_phase5d");
  } catch (e) {
    console.log("create skipped:", String(e.message || e));
  }
} finally {
  await sql.end({ timeout: 5 });
}
