# Phase 8 — Player journey results

**Fixture:** isolated `lorsain_phase62` (stamp `phase62_fixed`) on `:3011` when available.  
**World:** `awaiting_launch` / paused — competitive ballots deferred by design.  
**Tip at last audit pass:** post-bookmarks RC (QA `:3011` / `lorsain_phase62`; launch cert on `lorsain_phase8_launch`).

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
| Outcome | **pass** (FAQ + skip link live after rebuild) |

### J2 — Register / create politician (pre-launch)

| Field | Record |
| --- | --- |
| Starting account | New open registration `p8j2_nova` |
| Objective | Create politician with home constituency while awaiting launch |
| Navigation | Sign out Bram → `/register` → agenda (no politician) → `/create` → Greater Luren → LAB → journalist → Enter the arena → `/agenda` as Nova Elling |
| Obstacles | Ideology preset appeared applied but left positions unset (P8-X12); geography showed “Unknown province 0%” (P8-X11); create button stayed “Creating…” on `/create` while agenda already showed the new politician (P8-X13); Following still listed CR from prior Bram session (P8-X14) |
| Instructions understandable? | Yes — paused-world banner + first-steps checklist guided creation |
| State changes | Account + politician `Nova Elling` (LAB, Greater Luren, unelected); checklist advanced to 1 remaining (positions) |
| Errors | None hard-blocking after create succeeded |
| Improvements | Fixed preset reset, geography shares mapping, create navigation recovery |
| Outcome | **pass with friction** (create succeeded; preset/shares/nav bugs found and fixed in code) |

### J2r — Fresh register / create after P8-X11…X14 fixes

| Field | Record |
| --- | --- |
| Starting account | New open registration `p8j2r_mira` |
| Objective | Repeat full new-player create journey on corrected build |
| Navigation | `/register` → `/agenda` → `/create` → Greater Luren → CR → journalist → Social democrat preset → manual labor +8 → Enter the arena → `/politicians/mira-rosten` → `/agenda` → `/parties/PARTY_CR` → Follow → `/bookmarks` |
| Obstacles | None material |
| Regression checks | Geography `Electorate shares: Darsen 100%`; preset filled 16/16; manual +8 stuck; no stuck Creating…; menu stable as Mira Rosten CR · Greater Luren; Following empty until Follow; first steps complete |
| State changes | Account + politician Mira Rosten (CR, Greater Luren, unelected); server bookmark CR |
| Errors | None |
| Outcome | **pass** |

### J3 — Join Civic Reform and open leadership challenge

| Field | Record |
| --- | --- |
| Starting account | `qa61_b_phase62_fixed` (Bram Holt; left NU, joined CR) |
| Objective | Challenge sitting leader under membership rules |
| Navigation | `/login` → `/parties/PARTY_CR?section=leadership` → Join → Challenge → File candidacy |
| Obstacles | P8-X10 truncated membership list hid controls until fixed |
| Instructions understandable? | Yes — 72h cooldown copy; ballot UnavailableAction while awaiting launch |
| State changes | Open `challenge` contest; Bram filed; cooldown ~3 active days; ballots deferred |
| Errors | None after membership fix |
| Improvements | Separate membership query; UnavailableAction for ballots |
| Outcome | **pass** |

### J4 — Explore Assembly composition

| Field | Record |
| --- | --- |
| Starting account | Anonymous |
| Objective | See who holds the chamber |
| Navigation | `/` → `/assembly` |
| Obstacles | Initials leaked into accessible names (P8-X5); no stacked share bar on stale build |
| Improvements | SeatCompositionBar; decorative portraits |
| Outcome | **pass** (seat composition + hemicycle after rebuild) |

### J5 — Compare parties / ideology

| Field | Record |
| --- | --- |
| Starting account | Anonymous |
| Objective | See differences between LAB and CR |
| Navigation | `/parties` → `/politics/compare` |
| Obstacles | None material after rebuild |
| Outcome | **pass** |

### J6 — Polling desk readability

| Field | Record |
| --- | --- |
| Starting account | Anonymous |
| Objective | Read published polling |
| Navigation | `/elections/polling` |
| Obstacles | Text-only lists on older UI |
| Improvements | Colored share bars + trend mini-chart; honest empty states |
| Outcome | **pass** (no polls yet — empty states clear) |

### J7 — Draft legislation while paused

| Field | Record |
| --- | --- |
| Starting account | Bram Holt (no Assembly seat) |
| Objective | Draft bill, understand introduction block |
| Navigation | `/assembly/bills/new` → select provision → leave → return |
| Obstacles | None |
| Instructions understandable? | Yes — “Introduction deferred” with next-step link |
| State changes | Draft restored with title/summary after navigation |
| Improvements | Local draft persistence + UnavailableAction |
| Outcome | **pass** |

### J8 — Bookmarks / notifications QoL

| Field | Record |
| --- | --- |
| Starting account | Bram Holt (signed in) |
| Objective | Follow a party; open bookmarks hub |
| Navigation | CR Follow → `/bookmarks` |
| Obstacles | None |
| State changes | Civic Reform listed under Following + Recent |
| Outcome | **pass** (notifications hub still lightly exercised) |

## Notes

- Post-rebuild: `/calendar`, `/politics/compare`, sectioned `/parties/PARTY_CR`, and help FAQ verified.
- P8-X9 (party section RSC crash) found and fixed during rebuild verification.
- J1, J2r, J3–J8 **pass**; original J2 remains **pass with friction** (defects fixed before J2r).
- Bookmark isolation API verified with two accounts on the same browser origin.
- Visual screenshot pack under `docs/qa/phase8/screenshots/` (incl. J2r agenda + bookmarks).
