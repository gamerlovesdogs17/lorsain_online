import argon2 from "argon2";
import postgres from "postgres";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase5d";
const pass = process.env.QA_PASSWORD ?? "QaPhase5E-pass-32chars!!";
const stamp = process.env.QA_STAMP ?? Date.now().toString(36);

const sql = postgres(DATABASE_URL, { max: 1 });
const hash = await argon2.hash(pass);

const users = [
  { username: `qa5e_a_${stamp}`, email: `qa5e_a_${stamp}@example.test` },
  { username: `qa5e_b_${stamp}`, email: `qa5e_b_${stamp}@example.test` },
];

for (const u of users) {
  await sql`
    insert into accounts (username, email, email_verified, password_hash, role, created_at, updated_at)
    values (${u.username}, ${u.email}, true, ${hash}, 'player', now(), now())
    on conflict do nothing
  `;
}

// Ensure registration mode open for browser flows
await sql`
  update world_state
  set metadata = coalesce(metadata, '{}'::jsonb) || ${sql.json({ registrationMode: "open" })}
`;

console.log(JSON.stringify({ stamp, password: pass, users }, null, 2));
await sql.end({ timeout: 5 });
