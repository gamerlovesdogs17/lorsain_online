# Phase 8F — Administrator political office management

**Status:** Implemented + functionally verified on isolated `lorsain_phase62` (2026-12-13).  
**Scope:** In-game political offices only — not account role elevation.  
**Note:** Do not confuse with account administrator permissions — this tool mutates political officeholders (Assembly seats, ministers, Speaker, President, party leadership roles) and related authoritative records only.

## Surfaces

| Surface | Path |
| --- | --- |
| Admin UI | `/admin/offices` (linked from `/admin`) |
| Search API | `GET /api/admin/offices/search?q=` |
| Snapshot API | `GET /api/admin/offices/politician/[id]` |
| Assign API | `POST /api/admin/offices/assign` |
| Remove API | `POST /api/admin/offices/remove` |
| Service | `packages/db/src/services/admin-office-management.ts` |
| Cert script | `scripts/qa-phase8-office-cert.mjs` |

## Supported offices

- Assembly seat (`seatId`, e.g. `C002-02`) — does **not** relocate home constituency
- Presidency (`office_holders` / `president`)
- Assembly Speaker (`assembly_speaker`)
- Cabinet portfolio (`cabinet_appointments`)
- Party leadership role (`party_memberships.role`)

## Safety

- `requireAdmin` / `isAdminRole` on every route
- `confirmDisplace: true` required for replacement
- Audit log entries `admin_office_*` with actor, target, previous/displaced context, reason, timestamps, office/constituency identifiers
- President ↔ minister incompatibility blocked unless `overrideIncompatibility` (consequences explained in UI before confirm)
- Party Assembly seat totals recounted after seat changes
- Allowed while paused / awaiting launch; does not advance calendar
- Non-admin service calls throw `Admin only`

## Certification evidence (scripted, 2026-12-13)

Database: `lorsain_phase62` @ `127.0.0.1:54329`  
Actor: `qa61_admin_phase62_fixed` (role `admin`)  
Target politician: Nova Elling (`nova-elling`)

| Check | Result | Detail |
| --- | --- | --- |
| 8F-seat-assign | PASS | Displaced NPC on vacant-needed seat `C002-02` |
| 8F-seat-holder | PASS | Nova recorded as holder |
| 8F-home-unchanged | PASS | Home remained `C002` → `C002` |
| 8F-party-seat-total | PASS | Party seat total stable after displace/restore (124) |
| 8F-seat-restore | PASS | Prior NPC restored |
| 8F-seat-restored-holder | PASS | Holder matches prior NPC |
| 8F-leader-assign | PASS | Nova assigned LAB leader |
| 8F-leader-role | PASS | Role `leader` |
| 8F-prior-demoted | PASS | Prior leader demoted to `member` |
| 8F-leader-restore | PASS | Ana Mirev restored |
| 8F-audit-rows | PASS | `admin_office_*` audit count=14 |
| 8F-nonadmin-denied | PASS | Non-admin actor refused |

## Manual / browser verification checklist

- [x] Admin can search player + NPC politicians (Nova Elling search hit)
- [x] Assign vacant cabinet portfolio → cabinet page updates (Environment → Nova; party share CR 6 / LAB 6 / Unaffiliated 1)
- [x] Replace/remove minister → prior holder vacated; Environment restored to vacant after remove
- [x] Assign Assembly seat → holder + home constituency unchanged (scripted)
- [x] Assign party leader → prior leader demoted to member (scripted; restored)
- [x] Non-admin receives 403 / `notFound` on UI (fixture briefly had `role=player` → notFound; restored to `admin`; root cause P8-X15)
- [x] Unauthorized POST / non-admin service call rejected

## Browser journey (cabinet — 8L)

| Field | Record |
| --- | --- |
| Account | `qa61_admin_phase62_fixed` (Dana Admin) |
| Obstacle | Account role had been demoted to `player` on QA DB → `/admin` and `/admin/offices` returned notFound |
| Fix | Restored `accounts.role = admin` on isolated QA only; seed/integrity safeguards (P8-X15) |
| Actions | Search Nova → assign Environment with confirm + reason → verify `/executive/cabinet` → remove Environment → Cabinet: none |
| Outcome | **pass** for cabinet assign/remove + live roster update |

## Constitutional consistency notes

- Simultaneous President + minister blocked without explicit override.
- Seat assignment never silently changes home constituency.
- Party leadership assign demotes prior leader; does not invent a parallel contest or auto-resolve an open leadership election.
- Administrative overrides remain distinct from ordinary constitutional appointment procedures (cabinet appoint by President vs admin offices tool).

## Fixture note

If QA admin fixtures lose `admin`/`owner` role, office management routes intentionally 404 (do not expose the surface). Re-seed or set role on the isolated DB only — never on production. See P8-X15.
