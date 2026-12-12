# Phase 5D Completion Report

**Status:** RC ready for stakeholder review (no deploy, no calendar start, no invites).  
**Final SHA:** `2683c2f`  
**Scope:** Player experience, navigation, and visual overhaul (Concept D preserved).

## Delivered waves

### Audit
- `docs/PHASE5D_UX_AUDIT.md` — route matrix, §29 semantic ban, reference patterns.
- Reference screenshots copied to `docs/qa/phase5d/references/` (not for production shipping).

### Wave A — Shell & foundations
- Shared `getShellPlayer()` / approved portrait helper (`owned-politician.ts`).
- Grouped mega-nav, PlayerMenu, GlobalSearch (`/api/search`), InstitutionalSubnav.
- Shared `PoliticianPortrait`; retired unused `GameClock`.
- Homepage hero + career band; split-screen auth; `/help` handbook.
- Developments feed: who/what + links; OOC events dropped from public feed.
- Design token `--space-5` added.

### Wave B — Onboarding & personal HQ
- Create form: numbered sections + sticky candidate file checklist.
- Agenda: fixed `mo` → in-game days; removed `TERENA_2028`; deadline alert; home race priority; national cycle rollup.
- Compose: searchable `PoliticianPicker` + `?to=`/`?slug=` preselect.
- Profile: bio editor, relocation API (penalty off), shared portrait, shell identity.

### Wave C — Political workspaces
- Elections: removed `.limit(20)`; national cycle grouping; display names (schedule titles use constituency name).
- Assembly: leadership strip + InstitutionalSubnav; bills Floor/earlier-stage tables.
- Parties: comparison table with chair, members, seats, stance chips.
- Laws: title-category navigation polish.

### Wave D — Admin & RC
- Admin UX settings (portrait publish mode, relocation penalty flag) via locked world metadata + password confirm.
- Portrait upload honors `portraitPublishMode=publish_immediate`.
- Typecheck green (`apps/web` `tsc --noEmit`).

## Explicit non-goals (honored)
- No post-launch systems; procedural news stays abandoned.
- No production wipe, deadline resets, auto-deploy, calendar start, or invites.
- No new paid services; Concept D paper/teal (not PPUSA navy/purple).

## Relocation penalty
Documented and admin-toggleable; **disabled by default**. Relocate API never applies a penalty today. Enabling the flag alone does not invent support math until sim wiring is confirmed.

## Follow-ups for stakeholders
1. Visual QA screenshots on staging after deploy (desktop + mobile) into `docs/qa/phase5d/`.
2. Browser acceptance of the 14 first-time workflows against a live world with a full 48-race cycle.
3. Confirm whether portrait default should stay `require_approval` at launch.
4. Optional: wire relocation penalty into electoral support when flag is on.
