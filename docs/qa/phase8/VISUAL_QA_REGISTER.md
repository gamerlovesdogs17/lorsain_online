# Phase 8 — Visual QA register

**Themes:** light + dark  
**Viewports:** desktop (~1280), tablet (~768), mobile (~390)  
**Base:** `http://127.0.0.1:3011` against `lorsain_phase62` after rebuild

| ID | Surface | Theme | Viewport | Observation | Status |
| --- | --- | --- | --- | --- | --- |
| V8-01 | `/` hero | light | desktop | Brand-forward hero; world banner awaiting launch | inspected (stale build) |
| V8-02 | `/assembly` chamber | light | desktop | Hemicycle + legend readable; stacked seat bar pending rebuild | inspected |
| V8-03 | `/parties` table | light | desktop | Seat bars + orientation text dense but usable | inspected |
| V8-04 | `/parties/PARTY_CR` | light | mobile-ish drawer | Stale monolithic layout; section IA pending rebuild | inspected |
| V8-05 | `/help` | light | desktop | Handbook present; FAQ pending rebuild | inspected |
| V8-06 | `/calendar` | — | desktop | 404 on stale process | fail (rebuild) |
| V8-07 | `/politics/compare` | both | desktop | Implemented in source; visual pass after rebuild | pending |
| V8-08 | `/elections/polling` | both | desktop | Colored bars + trend after rebuild | pending |
| V8-09 | Branding contact sheet | both | desktop | `docs/qa/phase8/branding-contact-sheet.html` | prepared |
| V8-10 | Portrait initials a11y | both | desktop | Fixed decorative portraits; re-verify names | pending |

## Before / after notes

- **Maps (8C):** geometry-fitted national view shipped earlier; re-check after rebuild at 390/768/1280.
- **Party IA (8D):** section nav should replace monolithic dump — stale build still showed full dump on `?section=leadership`.
- **Viz (8I):** seat composition, ideology meters, cabinet share, polling trend — code on `master`; screenshots after rebuild.
- **Brand (8G):** concepts prepared; production mark unchanged pending stakeholder pick.

## Capture checklist (post-rebuild)

- [ ] Assembly light/dark desktop + mobile
- [ ] Parties compare page
- [ ] CR leadership challenge UI (signed-in)
- [ ] Polling desk
- [ ] Cabinet party share
- [ ] Bookmarks + notifications
- [ ] Skip-link visible on keyboard focus
