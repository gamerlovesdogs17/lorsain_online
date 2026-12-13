# Phase 8 — Completion report

**RC evidence commit:** `7348f494b65f477d1aa1ac6404690d46189f721d`  
**origin/master tip at docs stamp:** `679abee81846c2b51ea814a14e4485d10dc7cca7` (SHA record only; no gameplay change)  
**Auto-deploy:** disabled  
**Production world:** remains paused / `awaiting_launch`  
**Phase 9:** not started  
**Branding:** concepts prepared — **awaiting stakeholder approval** (production mark unchanged)

This report does **not** declare Phase 8 fully complete while branding selection remains an external dependency. Technical release-candidate work for Waves 8A–8L is substantially verified on isolated QA.

## Wave status (8A–8L)

| Wave | Scope | Implementation | Independent verification | Classification |
| --- | --- | --- | --- | --- |
| **8A** Auth continuity | AuthSessionProvider; stable player menu | Implemented | J2r Mira menu stable across create→agenda→party→bookmarks | Functionally verified |
| **8B** Portraits | Keep approved during pending | Implemented | Prior journeys + decorative initials fix | Partially verified (prod stakeholder portrait deferred) |
| **8C** Maps | Fitted national view; party choropleth | Implemented | Assembly/mobile + party maps inspected | Visually inspected |
| **8D** Party IA | Sectioned party workspace | Implemented | CR overview/leadership after rebuild | Functionally verified |
| **8E** Leadership | Member challenges; 72h active cooldown; pause freeze | Implemented | Bram CR challenge journey | Functionally verified |
| **8F** Admin offices | Political office assign/remove + audit | Implemented | Cabinet browser + seat/leader script cert **12/12 PASS** | Functionally verified |
| **8G** Branding | 5 SVG concepts + contact sheet | Prepared | Contact sheet available | Awaiting stakeholder approval |
| **8H** Onboarding | Checklist, help FAQ, paused guidance | Implemented | J2r first-steps complete | Functionally verified |
| **8I** Visualization | Seat bars, meters, cabinet share, compare | Implemented | Screenshots + journeys | Visually inspected |
| **8J** QoL | Calendar, UnavailableAction, **account bookmarks**, notifications, drafts | Implemented | Bookmark isolation API **PASS**; J2r empty/follow states | Functionally verified |
| **8K** A11y / responsive | Skip link, focus, decorative portraits, touch | Implemented (core) | Skip + mobile assembly/CR | Partially complete (perf budgets light) |
| **8L** Journeys / visual / regression | Registers + launched integrity | In progress → RC | J2r clean pass; launch integrity **45/47** | Partially complete (2 documented launch flakes) |

## P8-X14 — Account-scoped bookmarks

- Persistence: `political_bookmarks` table (migration 0021), scoped by `account_id`
- API: `GET/POST /api/bookmarks` requires auth; unauthenticated → 401
- Cross-account remove cannot delete another account’s rows
- Legacy browser bookmarks are **not** auto-assigned on sign-in
- Verification script: `scripts/qa-phase8-bookmark-isolation.mjs` → **PASS** (A follows CR+LAB; B cannot see them; B follows NU; A retains CR; unauth read/write 401)

## P8-X15 — Administrator role drift

- **Root cause:** QA integrity/fixture paths could demote or overwrite staff roles (blanket demotion + upsert overwrite).
- **Corrections:** `mergeAccountRole` on fixture upsert; integrity demotions scoped; bootstrap refuses overwriting existing staff; regression `scripts/qa-fixture-role-merge.test.mjs` / admin integrity coverage.
- **Production risk:** ordinary production init must not demote existing admins; safeguards target QA seed/integrity, not new role-management UI.
- Political office management never mutates `accounts.role`.

## Political office management

See `docs/qa/phase8/OFFICE_MANAGEMENT_RESULTS.md` — cabinet browser pass; seat displace/restore + LAB leadership assign/restore + audit + non-admin denial **PASS**.

## Repeated new-player journey (J2r)

Account `p8j2r_mira` / politician **Mira Rosten** (CR, Greater Luren):

1. Registration → agenda (no politician) ✓  
2. Create flow: geography **Darsen 100%** ✓  
3. Social democrat preset → **16/16** positions ✓  
4. Manual labor stance → **+8** persisted ✓  
5. Submit → redirect `/politicians/mira-rosten` (no stuck Creating…) ✓  
6. Agenda: authenticated menu **Mira Rosten CR · Greater Luren**; first steps complete; Following empty ✓  
7. Party overview + Follow → bookmarks show CR only for this account ✓  
8. Elections/calendar opportunities visible on agenda ✓  

Screenshot: `docs/qa/phase8/screenshots/j2r-agenda-mira-light.png`

## Isolated launched-world certification

See `docs/qa/phase8/LAUNCHED_WORLD_CERTIFICATION.md`.

- DB `lorsain_phase8_launch` launched (`officialStartedAt` set, `paused=false`)
- Competitive integrity **45/47** pass; 2 documented fixture-pollution failures (censure vote composition; human-president `isNpc` restore trigger)
- NPC introduce flaky propensity fixed (`forceProposal` + chamber cap 48)

## Competitive integrity — paused vs launched

| Environment | Result |
| --- | --- |
| `lorsain_phase62` awaiting_launch | Competitive actions correctly gated (not weakened) |
| `lorsain_phase8_launch` active | 45/47 integrity cases pass |

## Branding (8G)

- Contact sheet: `docs/qa/phase8/branding-contact-sheet.html`
- Concepts A–E under `apps/web/public/brand/concepts/`
- **Not approved; production logo not replaced**

## Visual QA

See `docs/qa/phase8/VISUAL_QA_REGISTER.md` — assembly, CR leadership (light/dark/mobile), compare, help FAQ, cabinet share, J2r agenda, bookmarks following.

## Regression summary (RC pass)

| Suite | Result |
| --- | --- |
| `pnpm typecheck` (incl. sim-worker tsconfig) | pass |
| `pnpm --filter @lorsain/web build` | pass |
| Bookmarks unit + isolation script | pass |
| Leadership cooldown + pause unit | pass |
| Launch competitive integrity | 45/47 (2 documented) |
| Office cert script | 12/12 pass |

## Outstanding / release restrictions

1. **Stakeholder branding selection** — sole remaining approval gate for mark swap.  
2. Do not deploy / invite / unpause production / wipe production / begin Phase 9.  
3. Keep auto-deploy disabled.  
4. Two launch-integrity flakes remain environmental on shared launched DB.

## Manual deployment instructions (when stakeholder approves)

1. Confirm remote RC SHA on `master`.  
2. Apply migrations through bookmarks (`0021`) on production DB.  
3. Deploy web + sim-worker with auto-deploy still off until explicit enable.  
4. Do **not** set `officialStartedAt` / unpause until launch decision.  
5. Do **not** replace logo until branding pick recorded.  
6. Smoke: login, agenda, create blocked if already owned, admin offices 404 for non-admin.

## Deliverables index

| Document | Path |
| --- | --- |
| Defect register | `docs/qa/phase8/DEFECT_REGISTER.md` |
| Player journeys | `docs/qa/phase8/PLAYER_JOURNEY_RESULTS.md` |
| Visual QA | `docs/qa/phase8/VISUAL_QA_REGISTER.md` |
| Branding concepts | `docs/qa/phase8/BRANDING_CONCEPTS.md` |
| Office management | `docs/qa/phase8/OFFICE_MANAGEMENT_RESULTS.md` |
| Launched-world cert | `docs/qa/phase8/LAUNCHED_WORLD_CERTIFICATION.md` |
| This report | `docs/PHASE8_COMPLETION_REPORT.md` |
