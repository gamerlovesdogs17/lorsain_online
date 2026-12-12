# Canon Reconciliation — Lorsain Online

> **Phase 2B Deliverable**  
> Created: 2026-12-11 (independent review)  
> Owner: Engineering lead / Game designer  
> Related: [PHASE2_INDEPENDENT_REVIEW.md](PHASE2_INDEPENDENT_REVIEW.md) (DEF-012) · [PROJECT_MASTER_BIBLE.md](PROJECT_MASTER_BIBLE.md) · [MULTIPLAYER_GAME_DESIGN.md](MULTIPLAYER_GAME_DESIGN.md)

This document is the single authoritative record of every known discrepancy between the **Terena constitutional canon** (the institutional rules inherited from the original Lorsain project, treated as fixed by [PROJECT_MASTER_BIBLE.md §4](PROJECT_MASTER_BIBLE.md)) and the current **Lorsain Online MP implementation**.

Each row specifies: the **institutional source rule**, the **current MP implementation state**, the **discrepancy**, the **required correction**, whether **tests** cover the corrected state, and the **status**.

Status values: **OPEN** (not yet corrected) · **IN_PROGRESS** (correction started, not yet merged) · **FIXED** (corrected and test-verified).

---

## Conventions

- **Source** references the institutional rule document or constitution article. `ART_III` = Terena Constitution Article III. `ART_IV` = Article IV. Where the full constitution JSON is not yet imported, citations are to `data/terena_constitution.json` (Category 1 import) and confirmed by MULTIPLAYER_GAME_DESIGN.md prose.
- **MP Implementation** describes what the code or docs actually do today (as of Phase 2 MVP, 2026-12-11).
- **Required correction** describes what must change. It does **not** describe how to implement gameplay — that is the roadmap's job.
- Tests marked **needed** mean a test must be written as part of the correction.

---

## CR-001 — Presidential term length

| Field | Detail |
|---|---|
| **Source** | Terena Constitution ART_III — President of Terena serves a **5-year** term. |
| **MP Implementation** | `packages/content/src/world-config.ts` `presidentialTermYears: 5` → `ticksPerPresidentialTerm = 60`. Assembly remains 4 years / 48 ticks. |
| **Discrepancy** | Previously used 4-year presidential term; corrected. |
| **Required correction** | Done — keep docs/UI consistent; do not conflate with Assembly term. |
| **Tests** | `time.test.ts`, `world-config.test.ts`, `starting-figures.test.ts` assert 60 presidential / 48 Assembly. |
| **Status** | **FIXED** |

---

## CR-002 — Assembly term length

| Field | Detail |
|---|---|
| **Source** | Terena Constitution / electoral law — National Assembly term is **4 years**. |
| **MP Implementation** | Prose in MULTIPLAYER_GAME_DESIGN.md §7.1 says "likely 4 years" (marked OPEN). No `assemblyTermYears` constant exists in `world-config.ts`; the STV election lifecycle is correct. |
| **Discrepancy** | Minor: term is not formally locked in a constant; §7.1 OPEN flag should be resolved. Under 1-day=1-month mapping, 4-year Assembly term = **48 real days** (4 × 12 ticks), which is **correct and distinct** from the 5-year presidential term of 60 real days. |
| **Required correction** | Add `assemblyTermYears: 4` comment/constant to `world-config.ts`. Resolve §7.1 OPEN flag in MULTIPLAYER_GAME_DESIGN.md to "4 years — FIXED per canon." |
| **Tests** | `world-config.test.ts` and `time.test.ts` assert `assemblyTermYears * 12 === 48`. |
| **Status** | **FIXED** — `assemblyTermYears: 4` and `ticksPerAssemblyTerm` locked in world-config. |

---

## CR-003 — No Prime Minister / presidential executive

| Field | Detail |
|---|---|
| **Source** | MULTIPLAYER_GAME_DESIGN.md §9.1 — "Terena has **no Prime Minister**. The President is directly elected and heads the executive, appointing ministers within constitutional and political constraints." |
| **MP Implementation (Phase 2)** | Phase 2 code correctly contains no PM model. The defect is in `docs/IMPLEMENTATION_ROADMAP.md` Phase 3, which describes "President nominates PM; PM forms cabinet" — a parliamentary government formation pattern that contradicts canon. |
| **Discrepancy** | Phase 3 planning document describes a parliamentary PM system that does not exist in Terena. |
| **Required correction** | Rewrite Phase 3 in IMPLEMENTATION_ROADMAP.md to describe the canonical presidential executive: President appoints/dismisses ministers directly (no PM layer), legislative majority through coalition/confidence-and-supply, individual censure, bill signature/veto. Remove all PM references from Phase 3. |
| **Tests** | No code exists yet; test requirement applies when Phase 3 is implemented. |
| **Status** | **FIXED** — Phase 3 roadmap + `executive-authoritative` services: President appoints/dismisses ministers; no PM; no government-wide confidence motions. |

---

## CR-011 — Constitutional override threshold

| Field | Detail |
|---|---|
| **Source** | ART_V — two thirds of authorized Assembly membership (420 → **280**). Absolute majority **211**. |
| **MP Implementation** | `@lorsain/content/thresholds` — `CONSTITUTIONAL_OVERRIDE_THRESHOLD = 280`. Prior placeholder `ceil(211*1.5)=317` removed. |
| **Discrepancy** | Was incorrectly 317. |
| **Required correction** | Done. |
| **Tests** | `thresholds.test.ts`; legislature integrity. |
| **Status** | **FIXED** |

---

## CR-004 — Presidential appointment of ministers

| Field | Detail |
|---|---|
| **Source** | MULTIPLAYER_GAME_DESIGN.md §9.1 — President appoints ministers. §9.2 — "If the President is a human player, they appoint human or NPC politicians as ministers." |
| **MP Implementation** | TURN_ENGINE_DESIGN.md corrected to President. Phase 3 implements `cabinet_appointment` / dismissal under President authority only. |
| **Discrepancy** | None remaining in planning docs. |
| **Required correction** | Done for docs; Phase 3 code must enforce President-only permission. |
| **Tests** | Phase 3 permission test: only the sitting President (human or NPC officeholder — not an impersonated idle human) may appoint/dismiss ministers. |
| **Status** | **FIXED** — `appointMinister` / `dismissMinister` enforce sitting President only (`executive.integrity.test.ts`). |

---

## CR-005 — Individual ministerial censure

| Field | Detail |
|---|---|
| **Source** | MULTIPLAYER_GAME_DESIGN.md §9.3 — "Assembly members may table **ministerial censure** or related confidence instruments consistent with Terena constitutional rules." Individual censure can force resignations without toppling the full government. |
| **MP Implementation** | Phase 3 roadmap specifies **individual ministerial censure only**. Government-wide parliamentary confidence motions / early elections that contradict the presidential constitution are **out of scope**. |
| **Discrepancy** | None remaining in planning — censure is individual; no government-wide confidence motion. |
| **Required correction** | Done in roadmap; implement in Phase 3 code. |
| **Tests** | Censure passes → minister dismissed; fails → retained; President may dismiss before vote resolves. |
| **Status** | **FIXED** — `tableMinisterialCensure` / `resolveMinisterialCensure` (absolute majority 211); no government-wide confidence path. |

---

## CR-006 — Presidential bill signature and return

| Field | Detail |
|---|---|
| **Source** | Terena constitutional canon (presidential system) — the President must sign or return (veto) bills passed by the Assembly. Returned bills may be reconsidered by the Assembly. |
| **MP Implementation** | Phase 2C authoritative legislature: `passed_assembly` → presidential `sign`/`return`; returned bills open separate override votes (threshold 280); policy ledger exactly-once. |
| **Discrepancy** | None remaining for the Phase 2 signature/return/override loop. |
| **Required correction** | Done — see `legislature-authoritative.ts` and `docs/PHASE2C_LEGISLATIVE_REPORT.md`. |
| **Tests** | `legislature.integrity.test.ts` + two-human lifecycle steps 16–19. |
| **Status** | **FIXED** |

---

## CR-007 — Constitutional Court judicial confirmation

| Field | Detail |
|---|---|
| **Source** | MULTIPLAYER_GAME_DESIGN.md §10 — The Constitutional Court adjudicates disputes. Bench composition matters. Presidential system implies Presidential nomination of justices (subject to Assembly confirmation per standard Terena constitutional model). |
| **MP Implementation** | No Phase 3 code. Phase 3 roadmap had no reference to Court confirmation. §10 is marked "Later Expansion." |
| **Discrepancy** | Phase 3 planning omitted the Court even as a placeholder. Presidential nomination power over Court justices is a significant Phase 3 gameplay element that should at least be noted. |
| **Required correction** | Phase 3 roadmap should include a placeholder noting that Constitutional Court seat confirmation (Presidential nomination + Assembly confirmation) is in scope for Phase 3 or Phase 5+. The Phase 5+ table should be updated accordingly. |
| **Tests** | Later expansion — no tests required until Phase 3/5+ implementation begins. |
| **Status** | **FIXED** (Phase 3 placeholder) — `nominateCourtJustice` / `confirmCourtNomination`; full Court adjudication remains Phase 5+. |

---

## CR-008 — Presidential assumption date (January 20)

| Field | Detail |
|---|---|
| **Source** | Terena canonical calendar — the President formally assumes office on **January 20** of the year following their election. |
| **MP Implementation** | `WORLD_CONFIG` and all calendar initialisation code contain no reference to this date. The tick engine has no anchor for presidential handover timing. |
| **Discrepancy** | Presidential handover anchor date absent from configuration and calendar model. |
| **Required correction** | Add `presidentialAssumptionMonth: 1` and `presidentialAssumptionDay: 20` to `WORLD_CONFIG.institutions` or a dedicated `WORLD_CONFIG.constitution` block. Calendar initialisation for in-game presidential terms should use this anchor. |
| **Tests** | Add unit test: given a presidential election result month, `nextPresidentialAssumption(electionMonth)` returns the correct January 20 date. |
| **Status** | **FIXED** — `WORLD_CONFIG.institutions.presidentialAssumptionMonth/Day`; `nextPresidentialAssumption`; worker `applyDuePresidentialAssumptions`. |

---

## CR-009 — 420 Assembly seats / 48 STV constituencies

| Field | Detail |
|---|---|
| **Source** | PROJECT_MASTER_BIBLE.md §2 — "48 constituencies … 420 seat National Assembly, elected by STV." These are locked canon constants. |
| **MP Implementation** | `WORLD_CONFIG.institutions.assemblySeats === 420` and `constituencyCount === 48`. Seed, STV, hemicycle, and geography tests agree. |
| **Discrepancy** | None — assertion-level constants now live on `WORLD_CONFIG`. |
| **Required correction** | Done. |
| **Tests** | `world-config.test.ts`: `assemblySeats === 420`, `constituencyCount === 48`. |
| **Status** | **FIXED** |

---

## CR-010 — Time mapping: presidential term vs Assembly term (distinct)

| Field | Detail |
|---|---|
| **Source** | Canon: 5-year presidential term, 4-year Assembly term. Playtest: 1 real day = 1 in-game month. |
| **MP Implementation** | `WORLD_CONFIG.simulation.presidentialTermYears: 5` (60 ticks) and `assemblyTermYears: 4` (48 ticks). `describeTimeMapping()` prints both. OD-011 lists both. |
| **Discrepancy** | None. |
| **Required correction** | Done. |
| **Tests** | `time.test.ts` and `world-config.test.ts` assert 60 presidential / 48 Assembly. |
| **Status** | **FIXED** |

---

## Reconciliation summary

| ID | Rule | Status |
|---|---|---|
| CR-001 | Presidential term 5 years → 60 ticks | FIXED |
| CR-002 | Assembly term 4 years → 48 ticks (constant needed) | FIXED |
| CR-003 | No PM / presidential executive (roadmap correction) | FIXED |
| CR-004 | Presidential appointment of ministers (TURN_ENGINE_DESIGN fix) | FIXED |
| CR-005 | Individual ministerial censure (Phase 3 scope) | FIXED |
| CR-006 | Presidential bill signature/veto (Phase 3 scope) | FIXED |
| CR-007 | Constitutional Court confirmation (Phase 3 placeholder) | FIXED |
| CR-008 | January 20 presidential assumption date | FIXED |
| CR-009 | 420 seats / 48 constituencies — assertion tests needed | FIXED |
| CR-010 | Dual time mapping (presidential 60 / Assembly 48) explicit | FIXED |

---

*This document is the governing record for canon compliance. Update status fields as corrections are applied and verified.*
