# Phase 1 Development Log — Lorsain Online

> Living document. Update after each vertical slice.  
> Started: **2026-12-11**  
> Visual foundation: **Concept D — Contemporary Political Strategy** (approved)

---

## Phase 0 Closure

| Decision | Outcome |
|---|---|
| Visual direction | Concept D approved as authoritative production foundation |
| Launch cut | Phase 1 + Phase 2 MVP |
| Repository | Private during development |
| License | Proprietary / All Rights Reserved |
| Alternative concepts | Do **not** develop further A/B/C variants |

Independent review: 7 Concept D screens × 4 breakpoints = 28 renders; all passed document-width checks.

---

## Required Corrections (from Phase 0 approval)

Track until each is addressed in production code (not merely noted in prototypes).

| # | Correction | Status |
|---|---|---|
| 1 | Functional accessible mobile nav at every viewport (incl. &lt;390px); no overflow-clip concealment | Open — design system / shell |
| 2 | Verify all worldbuilding against canon; investigate 10-province prototype error | **Confirmed error** — see Canon Findings |
| 3 | Interactive electoral geography (maps); province lists supplement, do not replace | Phase 1 map slice |
| 4 | Dynamic dates / deadlines / election countdowns / stats — no hardcoded prototype values | Ongoing |
| 5 | Relationship UI respects imperfect information — no exact hidden sim values | Ongoing |
| 6 | Terminology: "default portrait" not "generated NPC portrait"; lightweight party-color placeholders | Open |
| 7 | Full portrait pipeline: upload, crop, WebP, validation, cache, moderation | Phase 1 portrait slice |
| 8 | Subset / optimize local WOFF2 fonts (~290 KiB prototype budget too high) | Open |
| 9 | Privacy controls for online-player presence / availability | Open |
| 10 | Strip prototype-only nav, labels, demo controls, fictional example data from production | Ongoing |

---

## Canon Findings

### Geography (correction #2)

Prototype Concept D incorrectly invented **10 fictional provinces** (Caldenmoor, Stenvale, Ashmore, Dunhollow, Vethmark, Westmere, Ironwood, Thorndale, etc.).

**Canonical source:** legacy `data/terena_geography.json`

| Fact | Canon |
|---|---|
| Country | Republic of Terena (`TER`), capital **Valen** |
| Assembly | 420 seats, **48** STV constituencies (`C001`–`C048`) |
| Provinces | **20 provinces + Federal District of Valen (`FDV`)** = 21 geographic units |
| Province IDs | `FDV`, `P01` Solenne … `P09` Aurel … `P20` Shuma |
| Constituencies | May cross province boundaries; seat counts vary (sum to 420) |

**Aurel (`P09`)** is a real province — the prototype correctly used P09 for the player but invented wrong sibling provinces and invented constituency names (e.g. "Aurel Central"). Production must use `C###` IDs and official names from canon GeoJSON / geography JSON.

### Parties

`terena_parties.json` matches prototype seat counts and colours (LAB 128, NU 110, CR 69, GRN 41, RL 35, PM 29, IND 8). Labour caucuses include **Reform Labour** (`FAC_LAB_REFORM`) — correct.

### Institutions

President (not PM) as head of state/government framing; National Assembly 420 — confirmed in master bible and geography.

---

## Implementation Progress

### 2026-12-11 — Phase 1 kickoff

**Done**
- Recorded Concept D / OD-VA1 / OD-VA2 production approval in open decisions.
- Documented canon geography discrepancy.
- Began monorepo scaffold (`packages/types`, `packages/db`, `packages/sim-core`, `packages/content`, `apps/web`, `apps/sim-worker`).
- Imported canonical Terena content pack (parties, geography) into `packages/content`.

**In progress**
- Drizzle schema for Phase 1 entities.
- Concept D design-token CSS as single design system.
- App shell with accessible responsive navigation.

**Next**
- Auth vertical slice (register / verify / session).
- Character creation + default portrait presentation.
- Seed script for 420 NPC Assembly seats from legacy starting figures.

**Deviations from architecture**
- None yet. Hosting vendor (OD-001) and object storage (OD-002) remain open; local Docker Postgres for development.

**Known issues**
- Legacy content pack path is external (`lorsain_project_package`); production seed should copy needed JSON into this repo under `packages/content/terena/` so builds are self-contained.

---

## Vertical Slice Checklist (template)

For each completed slice:

- [ ] Automated tests (unit / integration as applicable)
- [ ] Authorization + server-side validation
- [ ] Player + NPC scenarios exercised
- [ ] Screenshots at 1440×900, 1024×768, 834×1194, 390×844 (+ 360px)
- [ ] Compressed network transfer measured
- [ ] Accessibility / keyboard interaction checked
- [ ] Significant regressions resolved before next slice
