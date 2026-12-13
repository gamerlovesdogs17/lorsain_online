# Phase 8F — Administrator political office management

**Status:** Implemented (server + admin UI). Browser journey verification still open in Phase 8L.  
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

- [ ] Admin can search player + NPC politicians
- [ ] Assign vacant cabinet portfolio → cabinet page updates
- [ ] Replace minister → prior holder vacated; audit written
- [ ] Assign Assembly seat → dossier/assembly reflect seat; home constituency unchanged
- [ ] Assign party leader → prior leader demoted to member
- [ ] Non-admin receives 403 / `notFound` on UI
- [ ] Unauthorized POST rejected
