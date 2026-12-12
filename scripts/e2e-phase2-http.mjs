#!/usr/bin/env node
/**
 * HTTP multiplayer smoke against a running Next server (default :3010).
 * Two independent accounts: register → create politician → join parties →
 * message / block / endorse / open MVP election → file.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const rel of [".env", "apps/web/.env"]) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] == null) process.env[m[1]] = m[2];
  }
}

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3010";
const stamp = Date.now();

function jar() {
  const cookies = new Map();
  return {
    store(res) {
      const raw = res.headers.getSetCookie?.() ?? [];
      for (const c of raw) {
        const [pair] = c.split(";");
        const i = pair.indexOf("=");
        if (i > 0) cookies.set(pair.slice(0, i), pair.slice(i + 1));
      }
    },
    header() {
      return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    },
  };
}

async function req(j, method, urlPath, body) {
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Cookie: j.header(),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  j.store(res);
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

async function bootstrapPlayer(label, partyCanonHint) {
  const j = jar();
  const username = `http_${label}_${stamp}`;
  const email = `${username}@test.local`;
  const password = "HttpTestPass99!";
  let r = await req(j, "POST", "/api/auth/register", { username, email, password });
  if (!r.res.ok && r.res.status !== 201) {
    r = await req(j, "POST", "/api/auth/login", { email, password });
  }
  if (!r.res.ok) throw new Error(`${label} auth failed: ${JSON.stringify(r.data)}`);

  const partyId = label === "alice" ? "PARTY_LAB" : "PARTY_NU";
  r = await req(j, "POST", "/api/commands/create-politician", {
    fullName: `HTTP ${label} ${stamp}`,
    birthYear: 1985,
    homeConstituencyId: "C001",
    background: "local_council_veteran",
    partyId,
  });
  if (!r.res.ok) throw new Error(`${label} create pol: ${JSON.stringify(r.data)}`);
  const politician = r.data.politician ?? r.data;
  return { j, username, politician, label, partyId };
}

async function main() {
  console.log("Phase 2 HTTP E2E →", BASE);
  const health = await fetch(BASE).catch(() => null);
  if (!health?.ok && health?.status !== 200) {
    console.error("Server not reachable at", BASE);
    process.exit(1);
  }

  const a = await bootstrapPlayer("alice");
  const b = await bootstrapPlayer("bob");
  console.log("✓ two accounts + politicians");

  // Parties: scrape canon ids from /parties JSON is unavailable — use join via known seeded party
  // Fetch parties page and extract first data-party-id if present; else use DB via postgres.
  const postgres = (await import("postgres")).default;
  const sql = postgres(process.env.DATABASE_URL, { max: 2 });
  const [lab, nu] = await Promise.all([
    sql`select id from parties where short_name = 'LAB' limit 1`,
    sql`select id from parties where short_name = 'NU' limit 1`,
  ]);
  const polA = await sql`
    select p.id from politicians p
    join account_ownership o on o.politician_id = p.id
    join accounts a on a.id = o.account_id
    where a.username = ${a.username} and o.released_at is null limit 1
  `;
  const polB = await sql`
    select p.id from politicians p
    join account_ownership o on o.politician_id = p.id
    join accounts a on a.id = o.account_id
    where a.username = ${b.username} and o.released_at is null limit 1
  `;

  // Politicians already joined LAB/NU at create; verify membership rows
  const memA = await sql`
    select party_id from party_memberships where politician_id = ${polA[0].id} and left_at is null
  `;
  const memB = await sql`
    select party_id from party_memberships where politician_id = ${polB[0].id} and left_at is null
  `;
  if (memA[0]?.party_id !== lab[0].id || memB[0]?.party_id !== nu[0].id) {
    throw new Error("expected Alice=LAB Bob=NU memberships");
  }
  console.log("✓ different parties via create (LAB / NU)");

  let r = await req(a.j, "POST", "/api/messages/send", {
    recipientPoliticianId: polB[0].id,
    body: "Cross-party negotiation on C001.",
    channel: "ic",
    subject: "Talks",
  });
  if (!r.res.ok) throw new Error(`send: ${JSON.stringify(r.data)}`);
  console.log("✓ IC message A→B");

  r = await req(b.j, "POST", "/api/commands/block-politician", {
    politicianId: polA[0].id,
    action: "block",
  });
  if (!r.res.ok) throw new Error(`block: ${JSON.stringify(r.data)}`);

  r = await req(a.j, "POST", "/api/messages/send", {
    recipientPoliticianId: polB[0].id,
    body: "Should fail",
    channel: "ic",
  });
  if (r.res.status !== 403) throw new Error(`expected block 403, got ${r.res.status}`);
  console.log("✓ blocked send rejected");

  r = await req(a.j, "POST", "/api/commands/endorse", {
    toPoliticianId: polB[0].id,
    statement: "Respect across the aisle",
  });
  if (!r.res.ok) throw new Error(`endorse: ${JSON.stringify(r.data)}`);
  console.log("✓ endorsement");

  r = await req(a.j, "POST", "/api/commands/publish-statement", {
    body: "Public call for fair district contests.",
    audience: "public",
  });
  if (!r.res.ok) throw new Error(`statement: ${JSON.stringify(r.data)}`);
  console.log("✓ public statement");

  r = await req(a.j, "POST", "/api/elections/create-mvp", { constituencyId: "C001" });
  if (!r.res.ok) throw new Error(`create election: ${JSON.stringify(r.data)}`);
  const electionId = r.data.election.id;
  console.log("✓ MVP election created", electionId.slice(0, 8));

  r = await req(a.j, "POST", `/api/elections/${electionId}/file`);
  if (!r.res.ok) throw new Error(`file A: ${JSON.stringify(r.data)}`);
  r = await req(b.j, "POST", `/api/elections/${electionId}/file`);
  if (!r.res.ok) throw new Error(`file B: ${JSON.stringify(r.data)}`);
  console.log("✓ both candidates filed");

  r = await req(a.j, "GET", `/api/elections/${electionId}/poll`);
  if (!r.res.ok) throw new Error(`poll: ${JSON.stringify(r.data)}`);
  if (r.data.hiddenState || r.data.support) throw new Error("poll leaked hidden state");
  console.log("✓ poll returns imperfect shares only");

  // Unauthorized role: bob cannot set LAB roles
  r = await req(b.j, "POST", "/api/commands/set-party-role", {
    partyId: lab[0].id,
    targetPoliticianId: polA[0].id,
    role: "member",
  });
  if (r.res.status !== 403 && r.res.status !== 401) {
    throw new Error(`expected forbidden role change, got ${r.res.status}`);
  }
  console.log("✓ unauthorized leadership action rejected");

  await sql.end();
  console.log("\nPhase 2 HTTP E2E PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
