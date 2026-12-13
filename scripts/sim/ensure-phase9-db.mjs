#!/usr/bin/env node
import postgres from "postgres";

const adminUrl = process.env.PG_ADMIN_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain";
const dbName = process.env.PHASE9_DB ?? "lorsain_phase9_sim";

const sql = postgres(adminUrl, { max: 1 });
try {
  const rows = await sql`
    SELECT 1 FROM pg_database WHERE datname = ${dbName}
  `;
  if (rows.length) {
    console.log(`Database ${dbName} already exists`);
  } else {
    await sql.unsafe(`CREATE DATABASE "${dbName}"`);
    console.log(`Created database ${dbName}`);
  }
} finally {
  await sql.end({ timeout: 5 });
}
