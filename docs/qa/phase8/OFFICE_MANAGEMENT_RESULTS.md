# Phase 8F — Administrator political office management

**Status:** Implemented (server + admin UI). Browser verification **pass** on isolated `lorsain_phase62` (2026-12-13).  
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

## Supported offices

- Assembly seat (`seatId`, e.g. `C044-01`) — does **not** relocate home constituency
- Presidency (`office_holders` / `president`)
- Assembly Speaker (`assembly_speaker`)
- Cabinet portfolio (`cabinet_appointments`)
- Party leadership role (`party_memberships.role`)

## Safety

- `requireAdmin` / `isAdminRole` on every route
- `confirmDisplace: true` required
- Audit log entries `admin_office_*` with actor, target, previous/displaced context, reason
- President ↔ minister incompatibility blocked unless `overrideIncompatibility`
- Party Assembly seat totals recounted after seat changes
- Allowed while paused / awaiting launch; does not advance calendar

## Manual verification checklist

- [x] Admin can search player + NPC politicians (Nova Elling search hit)
- [x] Assign vacant cabinet portfolio → cabinet page updates (Environment → Nova; party share CR 6 / LAB 6 / Unaffiliated 1)
- [x] Replace/remove minister → prior holder vacated; Environment restored to vacant after remove
- [ ] Assign Assembly seat → dossier/assembly reflect seat; home constituency unchanged
- [ ] Assign party leader → prior leader demoted to member
- [x] Non-admin receives 403 / `notFound` on UI (fixture briefly had `role=player` → notFound; restored to `admin`)
- [ ] Unauthorized POST rejected (unit/integrity coverage elsewhere)

## Browser journey (8L)

| Field | Record |
| --- | --- |
| Account | `qa61_admin_phase62_fixed` (Dana Admin) |
| Obstacle | Account role had been demoted to `player` on QA DB → `/admin` and `/admin/offices` returned notFound |
| Fix | Restored `accounts.role = admin` on isolated QA only |
| Actions | Search Nova → assign Environment with confirm + reason → verify `/executive/cabinet` → remove Environment → Cabinet: none |
| Outcome | **pass** for cabinet assign/remove + live roster update |

## Fixture note

If QA admin fixtures lose `admin`/`owner` role, office management routes intentionally 404 (do not expose the surface). Re-seed or set role on the isolated DB only — never on production.
