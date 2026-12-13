# Phase 8 — Player journey results

**Fixture:** isolated `lorsain_phase62` (stamp `phase62_fixed`) on `:3011` when available.  
**World:** `awaiting_launch` / paused — competitive ballots deferred by design.  
**Tip at last audit pass:** see `PHASE8_COMPLETION_REPORT.md`.

Status key: pass · pass with friction · fail · blocked · deferred (rebuild)

## Journey log

### J1 — Anonymous visitor understands Lorsain

| Field | Record |
| --- | --- |
| Starting account | None |
| Objective | Answer “What is Lorsain?” and find how to start |
| Navigation | `/` → How it works `/help` → Elections |
| Obstacles | Stale QA build lacked FAQ section until rebuild; empty alert role on pages |
| Instructions understandable? | Hero + help first steps are clear; FAQ added for direct Q&A |
| State changes | N/A |
| Errors | None |
| Improvements | Help FAQ (`#faq`); skip link; defect P8-X1 |
| Outcome | **pass with friction** (pending rebuild for FAQ live) |

### J2 — Register / create politician (pre-launch)

| Field | Record |
| --- | --- |
| Starting account | New registration path |
| Objective | Create politician with home constituency |
| Navigation | `/register` → `/create` → geography picker → agenda |
| Obstacles | Create gated on auth; world paused messaging must stay visible |
| Outcome | **deferred** for full authenticated fixture pass after rebuild |

### J3 — Join Civic Reform and open leadership challenge

| Field | Record |
| --- | --- |
| Starting account | Ordinary CR member (fixture) |
| Objective | Challenge sitting leader under membership rules |
| Navigation | `/parties/PARTY_CR?section=leadership` → Challenge → contests panel |
| Obstacles | Stale build still monolithic party page; cooldown now 72h active |
| Improvements | Member challenge path + cooldown UI + UnavailableAction for ballots |
| Outcome | **deferred** (needs rebuilt server + signed-in CR member) |

### J4 — Explore Assembly composition

| Field | Record |
| --- | --- |
| Starting account | Anonymous |
| Objective | See who holds the chamber |
| Navigation | `/` → `/assembly` |
| Obstacles | Initials leaked into accessible names (P8-X5); no stacked share bar on stale build |
| Improvements | SeatCompositionBar; decorative portraits |
| Outcome | **pass with friction** on stale build; **expected pass** after rebuild |

### J5 — Compare parties / ideology

| Field | Record |
| --- | --- |
| Starting account | Anonymous |
| Objective | See differences between LAB and CR |
| Navigation | `/parties` → `/politics/compare` |
| Obstacles | Compare route 404 on stale QA build |
| Outcome | **deferred** until rebuild |

### J6 — Polling desk readability

| Field | Record |
| --- | --- |
| Starting account | Anonymous |
| Objective | Read published polling |
| Navigation | `/elections/polling` |
| Obstacles | Text-only lists on older UI |
| Improvements | Colored share bars + trend mini-chart |
| Outcome | **deferred** until rebuild |

### J7 — Draft legislation while paused

| Field | Record |
| --- | --- |
| Starting account | Sitting member |
| Objective | Draft bill, understand introduction block |
| Navigation | `/assembly/bills/new` |
| Improvements | Local draft persistence + UnavailableAction |
| Outcome | **deferred** (auth + rebuild) |

### J8 — Bookmarks / notifications QoL

| Field | Record |
| --- | --- |
| Starting account | Any signed-in |
| Objective | Follow a politician; scan alerts |
| Navigation | Politician dossier → Follow → `/bookmarks`; Alerts → `/notifications` |
| Outcome | **deferred** until rebuild |

## Notes

- `/calendar` returned **404** on the pre-rebuild `:3011` process — confirms Wave 8J calendar was not deployed to the running binary. Tracked as P8-X6 class issue.
- Repeat J3–J8 after QA rebuild completes; update outcomes in place.
