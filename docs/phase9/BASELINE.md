# Phase 9 — Development baseline

**Branch:** `phase9/competitive-upgrade`  
**Created from:** `master` @ `2fb50a74b4edb25c12a3d5661d37b7f00000d02c` (`bvc`)  
**Phase 8 integrity RC (reference):** `7348f494b65f477d1aa1ac6404690d46189f721d`  
**Phase 8 docs tip (mandate cited):** `1e5cc19b8b03835a7a1d0747c7722c2410188bbe`  
**Concept B brand commit:** `e3fc64031b17be03fbd462a282714be818a815b5`  
**Note:** Branding Concept B is already stakeholder-approved and applied; Phase 9 must not revert to the dome mark or treat logo selection as open.

## Reference repositories

| Repo | Path / URL | Tip recorded |
| --- | --- | --- |
| Lorsain Online | `C:\Users\zydlo\OneDrive\Desktop\lorsain_online` | Branch created `2fb50a74…`; living tip on `phase9/competitive-upgrade` |
| A House Divided | `C:\Users\zydlo\OneDrive\Desktop\AHDGame` (clone of https://github.com/lakesidegamedev/AHDGame) | `10b65b6c7b8c0be607a2a2011f3a99d780662e75` |

## Safeguards

- Do **not** rewrite production `master` for Phase 9 work; develop on `phase9/competitive-upgrade`.
- Do **not** resume Render, deploy, enable auto-deploy, launch the world, or send invitations.
- Isolated QA DBs only (`lorsain_phase62`, `lorsain_phase8_launch`, or a new `lorsain_phase9_*`).
- Preserve Terena institutions, calendar, ownership protections, portrait moderation, admin roles.

## Build baseline (2026-12-13)

| Check | Result |
| --- | --- |
| `pnpm typecheck` (workspace incl. sim-worker) | pass |

## License posture

See `THIRD_PARTY_CODE_REGISTER.md`. PolyForm NC reviewed; adapted imports recorded with Lakeside required notice.

## Phase 9 tip after Tier-1 scaffold

Living tip on `phase9/competitive-upgrade` (see `git log -1`).  
Lorsain systems inventory folded from exploration: `LORSAIN_SYSTEMS_INVENTORY.md`.
