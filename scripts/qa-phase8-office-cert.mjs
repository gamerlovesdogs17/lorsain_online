/**
 * Phase 8F — Assembly seat + party leadership office certification (isolated QA DB).
 * Usage: DATABASE_URL=postgres://…/lorsain_phase62 node scripts/qa-phase8-office-cert.mjs
 */
import postgres from "postgres";
import { createDb } from "../packages/db/src/index.ts";
import {
  adminAssignPoliticalOffice,
  adminRemovePoliticalOffice,
} from "../packages/db/src/services/admin-office-management.ts";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase62";
const dbUrl = new URL(DATABASE_URL);
if (!["127.0.0.1", "localhost"].includes(dbUrl.hostname)) throw new Error("Refuse non-local");
if (/prod/i.test(dbUrl.pathname)) throw new Error("Refuse production-like db");

const sql = postgres(DATABASE_URL, { max: 2 });
const db = createDb(DATABASE_URL);
const results = [];

function log(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(ok ? "PASS" : "FAIL", id, detail ?? "");
}

try {
  const adminAcc = (
    await sql`select id, username, role from accounts where email = ${"qa61_admin_phase62_fixed@example.test"} limit 1`
  )[0];
  if (!adminAcc || adminAcc.role !== "admin") {
    throw new Error(`Admin fixture missing or not admin (role=${adminAcc?.role})`);
  }
  const actor = { id: adminAcc.id, username: adminAcc.username, role: adminAcc.role };

  const nova = (
    await sql`select id, full_name, home_constituency_id, slug from politicians where slug = ${"nova-elling"} limit 1`
  )[0];
  if (!nova) throw new Error("Nova Elling fixture politician missing — run J2 create first or seed");

  // Prefer vacant seat; otherwise displace an NPC in Nova's home constituency (confirmDisplace).
  let seat = (
    await sql`
      select id, constituency_id, politician_id
      from assembly_seats
      where constituency_id = ${nova.home_constituency_id} and vacated_at is null and politician_id is null
      limit 1
    `
  )[0];
  if (!seat) {
    seat = (
      await sql`
        select s.id, s.constituency_id, s.politician_id
        from assembly_seats s
        join politicians p on p.id = s.politician_id
        where s.constituency_id = ${nova.home_constituency_id}
          and s.vacated_at is null
          and s.politician_id is not null
          and p.is_npc = true
        limit 1
      `
    )[0];
  }
  if (!seat) throw new Error("No usable assembly seat in Nova home constituency");
  const displacedHolderId = seat.politician_id;

  const homeBefore = nova.home_constituency_id;
  const partyBefore = (
    await sql`
      select p.canon_id, p.assembly_seats, pm.role
      from party_memberships pm
      join parties p on p.id = pm.party_id
      where pm.politician_id = ${nova.id} and pm.left_at is null
      limit 1
    `
  )[0];

  const assignSeat = await adminAssignPoliticalOffice(db, actor, {
    kind: "assembly_seat",
    politicianId: nova.id,
    seatId: seat.id,
    reason: "Phase 8F assembly seat certification",
    confirmDisplace: true,
  });
  log("8F-seat-assign", assignSeat.ok, assignSeat.ok ? seat.id : assignSeat.error);

  const seatAfter = (
    await sql`select politician_id, constituency_id from assembly_seats where id = ${seat.id} limit 1`
  )[0];
  log("8F-seat-holder", seatAfter?.politician_id === nova.id, seatAfter?.politician_id);

  const homeAfter = (
    await sql`select home_constituency_id from politicians where id = ${nova.id}`
  )[0];
  log(
    "8F-home-unchanged",
    homeAfter?.home_constituency_id === homeBefore,
    `${homeBefore} → ${homeAfter?.home_constituency_id}`,
  );

  if (partyBefore) {
    const partyAfter = (
      await sql`select assembly_seats from parties where canon_id = ${partyBefore.canon_id} limit 1`
    )[0];
    // Same-party displace keeps totals; vacant→member would increase by 1.
    const displacedParty = displacedHolderId
      ? (
          await sql`
            select p.canon_id from party_memberships pm
            join parties p on p.id = pm.party_id
            where pm.politician_id = ${displacedHolderId} and pm.left_at is null
            limit 1
          `
        )[0]
      : null;
    const expected =
      displacedParty?.canon_id === partyBefore.canon_id
        ? Number(partyBefore.assembly_seats)
        : Number(partyBefore.assembly_seats) + 1;
    log(
      "8F-party-seat-total",
      Number(partyAfter?.assembly_seats) === expected,
      `${partyBefore.assembly_seats} → ${partyAfter?.assembly_seats} (expected ${expected})`,
    );
  }

  // Restore prior NPC holder when we displaced; otherwise clear Nova.
  if (displacedHolderId) {
    const restoreSeat = await adminAssignPoliticalOffice(db, actor, {
      kind: "assembly_seat",
      politicianId: displacedHolderId,
      seatId: seat.id,
      reason: "Phase 8F restore displaced NPC seat holder",
      confirmDisplace: true,
    });
    log("8F-seat-restore", restoreSeat.ok, restoreSeat.ok ? displacedHolderId : restoreSeat.error);
    const restored = (await sql`select politician_id from assembly_seats where id = ${seat.id}`)[0];
    log("8F-seat-restored-holder", restored?.politician_id === displacedHolderId, restored?.politician_id);
  } else {
    const removeSeat = await adminRemovePoliticalOffice(db, actor, {
      kind: "assembly_seat",
      politicianId: nova.id,
      seatId: seat.id,
      reason: "Phase 8F restore vacant seat",
      confirmDisplace: true,
    });
    log("8F-seat-remove", removeSeat.ok, removeSeat.ok ? "vacated" : removeSeat.error);
    const seatVacated = (await sql`select politician_id from assembly_seats where id = ${seat.id}`)[0];
    log("8F-seat-vacant", seatVacated?.politician_id == null, seatVacated?.politician_id);
  }

  // Party leadership: temporarily appoint Nova as LAB leader, then restore prior.
  const lab = (await sql`select id, canon_id from parties where canon_id = ${"PARTY_LAB"} limit 1`)[0];
  const priorLeader = (
    await sql`
      select pm.politician_id, pol.full_name
      from party_memberships pm
      join politicians pol on pol.id = pm.politician_id
      where pm.party_id = ${lab.id} and pm.role = ${"leader"} and pm.left_at is null
      limit 1
    `
  )[0];

  const assignLeader = await adminAssignPoliticalOffice(db, actor, {
    kind: "party_role",
    politicianId: nova.id,
    partyId: lab.id,
    role: "leader",
    reason: "Phase 8F party leadership certification",
    confirmDisplace: true,
  });
  log("8F-leader-assign", assignLeader.ok, assignLeader.ok ? "Nova leader" : assignLeader.error);

  const novaRole = (
    await sql`
      select role from party_memberships
      where politician_id = ${nova.id} and party_id = ${lab.id} and left_at is null
    `
  )[0];
  log("8F-leader-role", novaRole?.role === "leader", novaRole?.role);

  if (priorLeader) {
    const priorRole = (
      await sql`
        select role from party_memberships
        where politician_id = ${priorLeader.politician_id} and party_id = ${lab.id} and left_at is null
      `
    )[0];
    log("8F-prior-demoted", priorRole?.role === "member", priorRole?.role);

    const restore = await adminAssignPoliticalOffice(db, actor, {
      kind: "party_role",
      politicianId: priorLeader.politician_id,
      partyId: lab.id,
      role: "leader",
      reason: "Phase 8F restore prior LAB leader",
      confirmDisplace: true,
    });
    log("8F-leader-restore", restore.ok, restore.ok ? priorLeader.full_name : restore.error);
  } else {
    await adminRemovePoliticalOffice(db, actor, {
      kind: "party_role",
      politicianId: nova.id,
      reason: "Phase 8F clear temporary leader",
      confirmDisplace: true,
    });
    log("8F-leader-restore", true, "no prior leader; cleared Nova");
  }

  const audits = await sql`
    select event_type, actor_account_id, target_id, payload
    from audit_log
    where event_type like 'admin_office_%'
      and actor_account_id = ${adminAcc.id}
      and created_at > now() - interval '1 hour'
    order by created_at desc
    limit 20
  `;
  log("8F-audit-rows", audits.length >= 2, `count=${audits.length}`);

  const forbidden = await adminAssignPoliticalOffice(
    db,
    { id: nova.id, username: "p8j2_nova", role: "player" },
    {
      kind: "party_role",
      politicianId: nova.id,
      partyId: lab.id,
      role: "whip",
      reason: "should fail",
      confirmDisplace: true,
    },
  ).catch((e) => ({ ok: false, error: String(e.message ?? e) }));
  log("8F-nonadmin-denied", !forbidden.ok, forbidden.error ?? "denied");

  console.log(JSON.stringify({ database: dbUrl.pathname.slice(1), results }, null, 2));
  const failed = results.filter((r) => !r.ok);
  process.exit(failed.length ? 1 : 0);
} finally {
  await sql.end({ timeout: 5 });
}
