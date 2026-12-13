# Phase 8 — Visual QA register

**Themes:** light + dark  
**Viewports:** desktop (~1280), tablet (~768), mobile (~390)  
**Base:** `http://127.0.0.1:3011` against `lorsain_phase62` after rebuild  
**Screenshot pack:** `docs/qa/phase8/screenshots/`

| ID | Surface | Theme | Viewport | Observation | Status |
| --- | --- | --- | --- | --- | --- |
| V8-01 | `/` hero | light | desktop | Brand-forward hero; world banner awaiting launch | inspected |
| V8-02 | `/assembly` chamber | light | desktop | Seat composition bar + hemicycle + clean names | inspected · screenshot |
| V8-03 | `/assembly` chamber | light | mobile 390 | Hamburger nav; composition bar readable; leadership cards stack | inspected · screenshot |
| V8-04 | `/parties` table | light | desktop | Seat bars + orientation text dense but usable | inspected |
| V8-05 | `/parties/PARTY_CR?section=leadership` | light | desktop | Section nav; 72h cooldown; open challenge; candidacy filed; UnavailableAction ballots | inspected · screenshot |
| V8-06 | `/parties/PARTY_CR?section=leadership` | dark | desktop | Cooldown + contest readable; theme contrast OK | inspected · screenshot |
| V8-07 | `/parties/PARTY_CR?section=leadership` | light | mobile 390 | Tabs scroll; offices + contests usable | inspected · screenshot |
| V8-08 | `/help#faq` | light | desktop | FAQ answers mandate §4 questions | inspected · screenshot |
| V8-09 | `/calendar` | light | desktop | Live after rebuild; fixture races listed | inspected |
| V8-10 | `/politics/compare` | light | desktop | Seat bar + orientation meters (LAB vs NU) | inspected · screenshot |
| V8-11 | `/elections/polling` | light | desktop | Honest empty states when no polls | inspected |
| V8-12 | Branding contact sheet | both | desktop | `docs/qa/phase8/branding-contact-sheet.html` | prepared |
| V8-13 | Portrait initials a11y | both | desktop | Decorative portraits; accessible names without initials prefix | inspected |
| V8-14 | `/agenda` J2r Mira | light | desktop | Auth menu stable; first steps complete; Following empty | inspected · screenshot |
| V8-15 | `/bookmarks` Mira + CR follow | light | desktop | Account-scoped Following + device recent copy | inspected · screenshot |
| V8-16 | `/notifications` Mira | light | desktop | Empty inbox state clear | inspected |
| V8-17 | `/admin/offices` | light | desktop | Admin office tool (prior session) | inspected |
| V8-18 | Branding contact sheet | both | desktop | Five concepts × sizes × light/dark × wordmark + current mark | prepared · **PNG** |
| V8-19 | Branding PNG | both | desktop | `branding-contact-sheet.png` viewable offline | prepared |

## Before / after notes

- **Maps (8C):** geometry-fitted national view shipped; mobile assembly composition verified at 390px.
- **Party IA (8D):** section nav verified post-rebuild; leadership-only section no longer dumps full platform.
- **Viz (8I):** seat composition, ideology meters, compare page captured.
- **Brand (8G):** concepts prepared; production mark unchanged pending stakeholder pick.

## Capture checklist

- [x] Assembly light desktop + mobile
- [x] Parties compare page
- [x] CR leadership challenge UI (signed-in) light + dark + mobile
- [x] Help FAQ
- [x] Polling empty state (no published polls)
- [x] Cabinet party share screenshot (`cabinet-party-share-light.png`)
- [x] Bookmarks following (`bookmarks-following-mira-light.png`)
- [x] J2r agenda (`j2r-agenda-mira-light.png`)
- [x] Notifications empty state (inspected; screenshot optional)
- [ ] Skip-link visible on keyboard focus (behavior verified earlier; photo optional)
