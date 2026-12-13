# Phase 8 — Completion report (in progress)

**Mandate tip referenced:** `e6b3c17`  
**Current tip:** see latest `master` (docs + create/geography/stance fixes after `2cb320d`)  
**Auto-deploy:** disabled  
**Production world:** remains paused / `awaiting_launch`  
**Phase 9:** not started

This report does **not** declare Phase 8 complete. Branding selection, full competitive integrity against a launched-world DB, and remaining visual captures remain open.

## Wave status (8A–8L)

| Wave | Scope | Implementation | Independent verification | Notes |
| --- | --- | --- | --- | --- |
| **8A** Auth continuity | AuthSessionProvider, shell player stability | Implemented | Partially verified earlier | Re-test after rebuild |
| **8B** Portraits | Keep approved during pending; resolve paths | Implemented | Partially verified | Stakeholder portrait case needs prod-authorized inspect |
| **8C** Maps | Fitted national view; party choropleth | Implemented | Partially verified | Mobile assembly composition inspected |
| **8D** Party IA | Sectioned party workspace | Implemented | Verified after rebuild | Fixed P8-X9 RSC parse crash |
| **8E** Leadership | Member challenges + **72h active cooldown**, admin config, pause freeze | Implemented | Browser CR challenge **pass** (Bram) | Cooldown trigger = member challenge open, not candidacy filing |
| **8F** Admin offices | Political office assign/remove | Implemented | Cabinet assign/remove browser **pass** | Account roles unchanged; seat/leader cases still open |
| **8G** Branding | 5 concepts + contact sheet | Prepared | Stakeholder approval pending | Production mark unchanged |
| **8H** Onboarding | Checklist, help, paused guidance, FAQ | Implemented | FAQ + J2 create path verified | Create preset/shares bugs found on J2 and fixed |
| **8I** Visualization | Seat bars, ideology meters, cabinet share, polling, compare | Implemented | Compare + Assembly composition verified | Authoritative data only |
| **8J** QoL | Calendar, UnavailableAction adoption, bookmarks, notifications, draft save | Implemented | J7/J8 pass | Bookmarks still device-local (P8-X14) |
| **8K** A11y / responsive / perf | Skip link, focus, decorative portraits, reduced motion, touch targets | Implemented (core) | Skip link + mobile assembly/CR inspected | Perf budgets not fully re-run |
| **8L** Journeys / visual / regression | Journey register + visual QA | In progress | J1–J8 exercised | Screenshot pack started; competitive integrity needs launched DB |

## Features implemented (selected)

- Leadership challenge cooldown: default **72 active hours**, admin hours (0 disables), freeze on pause/resume, vacancy uncapped, remaining time surfaced, candidacy filing does not start cooldown.
- Political visualizations: `SeatCompositionBar`, `OrientationMeters`, `CabinetPartyShare`, `PollingShareBars`, `PollingTrendMini`, `/politics/compare`.
- QoL: `/bookmarks`, `/notifications`, bill draft localStorage, `UnavailableAction` on contests/bills/cabinet, agenda recent/following.
- A11y: skip-to-main, focus-visible rules, decorative portraits without initials-in-name.
- Help: new-player FAQ answering mandate §4 questions.
- Create-flow fixes: stable ideology draft baseline; geography province shares; create navigation recovery.

## Features independently verified

- CR member leadership challenge + cooldown messaging + candidacy without new cooldown (J3).
- Assembly seat composition + party compare (J4/J5).
- Bill draft persistence + UnavailableAction while paused (J7).
- Bookmarks follow CR (J8).
- Open registration → create politician Nova Elling while awaiting launch (J2, with friction).
- Help FAQ answers for new-player questions (J1).

## Interfaces visually inspected

See `docs/qa/phase8/VISUAL_QA_REGISTER.md` and `docs/qa/phase8/screenshots/`.

## Independently discovered defects

See `docs/qa/phase8/DEFECT_REGISTER.md` section **Independently discovered (audit)** (P8-X1…P8-X14).

## Quality-of-life improvements

- Political calendar, UnavailableAction adoption, bookmarks/notifications, draft save, agenda recent/following, compare page, create-flow reliability.

## Outstanding requirements

1. Stakeholder branding selection (8G) — do not auto-deploy.
2. Remaining visual captures (cabinet share, bookmarks hub, skip-link photo).
3. Browser verification checklist for admin office management (8F).
4. Production portrait investigation only where authorized.
5. Empty global `alert` region (P8-X8 — Next.js route announcer).
6. Account-scoped bookmarks (P8-X14).
7. Competitive integrity suites against a **launched** world DB (phase62 is correctly `awaiting_launch`; 12 legislature/executive/constitution cases refuse competitive actions there).
8. Full production-build / perf certification summary.
9. Phase 8 remains **incomplete** until branding decision + remaining verification evidence.

## Genuine blockers

- **Branding approval** external — concepts ready, deployment blocked by design.
- Competitive integrity certification against paused QA fixture is environmentally blocked without contaminating the mandated paused world (do not unpause).

## Limitations

- Bookmarks/recent are browser-local (not cross-device; not account-scoped yet).
- Polling trend requires ≥2 published polls.
- Competitive ballots correctly unavailable while awaiting launch.
- `pnpm typecheck` for `@lorsain/sim-worker` now has a local `tsconfig.json` (was printing `tsc` help without one).

## Regression summary (this pass)

| Suite | Result |
| --- | --- |
| `pnpm --filter @lorsain/web typecheck` | pass |
| `pnpm --filter @lorsain/sim-worker typecheck` | pass (after adding tsconfig) |
| `@lorsain/db` leadership-challenge + pause-stats | pass |
| `@lorsain/db` full integrity against phase62 `awaiting_launch` | 12 competitive intro/appoint/nominate cases fail as gated; not weakened |

## Deliverables index

| Document | Path |
| --- | --- |
| Defect register | `docs/qa/phase8/DEFECT_REGISTER.md` |
| Player journeys | `docs/qa/phase8/PLAYER_JOURNEY_RESULTS.md` |
| Visual QA | `docs/qa/phase8/VISUAL_QA_REGISTER.md` |
| Branding concepts | `docs/qa/phase8/BRANDING_CONCEPTS.md` |
| Office management | `docs/qa/phase8/OFFICE_MANAGEMENT_RESULTS.md` |
| Screenshots | `docs/qa/phase8/screenshots/` |
| This report | `docs/PHASE8_COMPLETION_REPORT.md` |
