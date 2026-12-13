# Phase 8 — Completion report (in progress)

**Mandate tip referenced:** `e6b3c17`  
**Current tip:** `19f8c7e` (and later commits on `master`)  
**Auto-deploy:** disabled  
**Production world:** remains paused / `awaiting_launch`  
**Phase 9:** not started

This report does **not** declare Phase 8 complete. Material verification (8L journeys on a rebuilt QA binary) remains outstanding.

## Wave status (8A–8L)

| Wave | Scope | Implementation | Independent verification | Notes |
| --- | --- | --- | --- | --- |
| **8A** Auth continuity | AuthSessionProvider, shell player stability | Implemented | Partially verified earlier | Re-test after rebuild |
| **8B** Portraits | Keep approved during pending; resolve paths | Implemented | Partially verified | Stakeholder portrait case needs prod-authorized inspect |
| **8C** Maps | Fitted national view; party choropleth | Implemented | Partially verified | Re-check responsive sizes |
| **8D** Party IA | Sectioned party workspace | Implemented | Verified after rebuild | Fixed P8-X9 RSC parse crash |
| **8E** Leadership | Member challenges + **72h active cooldown**, admin config, pause freeze | Implemented | Unit tests pass; browser CR challenge pending | Cooldown trigger = member challenge open, not candidacy filing |
| **8F** Admin offices | Political office assign/remove | Implemented | See OFFICE_MANAGEMENT_RESULTS | Account roles unchanged |
| **8G** Branding | 5 concepts + contact sheet | Prepared | Stakeholder approval pending | Production mark unchanged |
| **8H** Onboarding | Checklist, help, paused guidance, FAQ | Implemented | Partial browser | FAQ live after rebuild |
| **8I** Visualization | Seat bars, ideology meters, cabinet share, polling, compare | Implemented | Compare + Assembly composition verified | Authoritative data only |
| **8J** QoL | Calendar, UnavailableAction adoption, bookmarks, notifications, draft save | Implemented | Calendar live after rebuild | Auth journeys remaining |
| **8K** A11y / responsive / perf | Skip link, focus, decorative portraits, reduced motion, touch targets | In progress | Skip link + name a11y verified | Perf budgets not fully re-run |
| **8L** Journeys / visual / regression | Journey register + visual QA | In progress | Partial anonymous journeys pass | Auth CR challenge + screenshots remaining |

## Features implemented (selected)

- Leadership challenge cooldown: default **72 active hours**, admin hours (0 disables), freeze on pause/resume, vacancy uncapped, remaining time surfaced, candidacy filing does not start cooldown.
- Political visualizations: `SeatCompositionBar`, `OrientationMeters`, `CabinetPartyShare`, `PollingShareBars`, `PollingTrendMini`, `/politics/compare`.
- QoL: `/bookmarks`, `/notifications`, bill draft localStorage, `UnavailableAction` on contests/bills/cabinet, agenda recent/following.
- A11y: skip-to-main, focus-visible rules, decorative portraits without initials-in-name.
- Help: new-player FAQ answering mandate §4 questions.

## Independently discovered defects

See `docs/qa/phase8/DEFECT_REGISTER.md` section **Independently discovered (audit)** (P8-X1…).

## Outstanding requirements

1. Rebuild/restart QA on `:3011` and re-run journeys J2–J8.
2. Capture visual before/after for 8I/8D/8C at desktop/tablet/mobile × themes.
3. Signed-in Civic Reform member challenge end-to-end with cooldown messaging.
4. Stakeholder branding selection (8G) — do not auto-deploy.
5. Empty global `alert` region (P8-X8).
6. Production portrait investigation only where authorized.
7. Full typecheck/unit/integration/authorization suites summarized for certification.
8. Phase 8 remains **incomplete** until 8L certification evidence is filled.

## Genuine blockers

- **Branding approval** external — concepts ready, deployment blocked by design.
- **Authenticated journey coverage** incomplete — ordinary CR member challenge click-through still pending on fixtures.

## Limitations

- Bookmarks/recent are browser-local (not cross-device).
- Polling trend requires ≥2 published polls.
- Competitive ballots correctly unavailable while awaiting launch.

## Deliverables index

| Document | Path |
| --- | --- |
| Defect register | `docs/qa/phase8/DEFECT_REGISTER.md` |
| Player journeys | `docs/qa/phase8/PLAYER_JOURNEY_RESULTS.md` |
| Visual QA | `docs/qa/phase8/VISUAL_QA_REGISTER.md` |
| Branding concepts | `docs/qa/phase8/BRANDING_CONCEPTS.md` |
| Office management | `docs/qa/phase8/OFFICE_MANAGEMENT_RESULTS.md` |
| This report | `docs/PHASE8_COMPLETION_REPORT.md` |
