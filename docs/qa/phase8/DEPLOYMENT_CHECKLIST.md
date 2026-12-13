# Phase 8 — Production deployment checklist

**Status:** Instructions only — **do not deploy** until explicit stakeholder approval.  
**Auto-deploy:** keep **disabled**.  
**World:** remain `paused` / `awaiting_launch`.  
**Branding:** Concept B (hemicycle) is approved in-repo; shipping it live is part of the next authorized production deploy (no separate logo-only deploy required unless requested).

## Release candidate

| Field | Value |
| --- | --- |
| RC evidence commit | `7348f494b65f477d1aa1ac6404690d46189f721d` |
| Tip at this checklist authoring | see `origin/master` after final push |
| Required migration | `0021` — `political_bookmarks` (account-scoped) |
| Prior Phase 7.1 repairs | Apply any outstanding production repair scripts already documented for 7.1 before or with this deploy (cabinet init idempotent; no QA fixtures) |

## Pre-deploy

1. Confirm `git rev-parse origin/master` matches the approved SHA.
2. Take a **database backup** (Render Postgres snapshot / `pg_dump`).
3. Confirm production `DATABASE_URL` points at production only.
4. Confirm sim-worker uses production DB and is not pointed at QA (`lorsain_phase62` / `lorsain_phase8_*`).
5. Confirm no QA seed / fixture scripts are in the deploy pipeline.
6. Confirm portrait storage volume / bucket unchanged.
7. Confirm existing admin/owner account roles will not be rewritten by init (staff merge safeguards).
8. Confirm world metadata still lacks competitive launch (`officialStartedAt` unset or paused).

## Migration + deploy order (Render)

1. **Backup** production database.
2. **Migrate** production DB through journal including `0021_political_bookmarks` (use the repo migrate path with production `DATABASE_URL` only).
3. Deploy **web** service to the approved commit (manual deploy; auto-deploy off).
4. Deploy **sim-worker** to the same commit.
5. Verify worker heartbeat / logs healthy; worker must still no-op competitive progression while paused / awaiting launch.
6. Do **not** set `officialStartedAt`, unpause, send invitations, or wipe data.

### Cabinet / bookmarks notes

- Cabinet portfolio ensure is idempotent — safe if re-run.
- Bookmarks table is additive; legacy browser bookmarks are not auto-assigned to accounts.

## Post-deploy smoke (prefer read-only)

- [ ] Deployed revision SHA matches approval
- [ ] App health / home loads
- [ ] Sign-in persists across navigation (auth menu stable)
- [ ] Agenda loads for a known test account (or stakeholder account)
- [ ] Party overview + leadership sections load (Civic Reform)
- [ ] Leadership challenge UI readable; ballots correctly unavailable if still paused
- [ ] Candidate / politician portraits decode where approved variants exist (**stakeholder portrait case**)
- [ ] National map appears centered; party representation map fills
- [ ] `/admin/offices` available to admins only (404 for players)
- [ ] Cabinet page loads; do **not** reassign live ministers for demo
- [ ] Bookmarks API 401 when signed out; follow stays account-scoped
- [ ] `/calendar` and `/help#faq` load
- [ ] Statistics continuity (no wipe of calibrated history)
- [ ] Worker healthy; no competitive calendar advancement while paused
- [ ] Registration still available if policy allows
- [ ] World banner still awaiting launch / paused

## Explicit non-actions

- No production unpause / launch
- No invitations
- No logo/favicon swap without branding approval
- No Phase 9 start
- No consequential office appointments on legitimate politicians for smoke theater
