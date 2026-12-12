import postgres from "postgres";
const sql = postgres("postgres://lorsain:lorsain@127.0.0.1:54329/lorsain", { max: 1 });
try {
  const r = await sql`SELECT 1 as ok`;
  console.log("DB OK", r[0]);
} catch (e) {
  console.error("DB FAIL", e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
