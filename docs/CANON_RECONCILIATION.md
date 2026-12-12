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
| **Tests** | Add assertion confirming `assemblyTermYears * 12 === 48`. **Needed.** |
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
| **Status** | **FIXED** — Phase 3 roadmap describes presidential executive only; no PM layer. |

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
| **MP Implementation** | No Phase 3 code yet. TURN_ENGINE_DESIGN.md §5 table still contains the row "Cabinet appointment by PM — Immediate" (PM is wrong). |
| **Discrepancy** | TURN_ENGINE_DESIGN.md incorrectly attributes cabinet appointment to a PM. |
| **Required correction** | Update TURN_ENGINE_DESIGN.md §5 row to "Cabinet appointment by **President** — Immediate." When Phase 3 is implemented, `cabinet_appointment` command must be issued by `PRESIDENT` role, not `PM`. |
| **Tests** | Phase 3 implementation must include a permission test: only the President (or NPC shadow) may appoint/dismiss ministers. |
| **Status** | **OPEN** |

---

## CR-005 — Individual ministerial censure

| Field | Detail |
|---|---|
| **Source** | MULTIPLAYER_GAME_DESIGN.md §9.3 — "Assembly members may table **ministerial censure** or related confidence instruments consistent with Terena constitutional rules." Individual censure can force resignations without toppling the full government. |
| **MP Implementation** | No Phase 3 code. The original Phase 3 roadmap described a full parliamentary confidence motion (vote of no confidence in government) but did not distinguish individual ministerial censure. |
| **Discrepancy** | Individual ministerial censure (against a single minister, not the full executive) is a canonical instrument that was absent from Phase 3 planning. |
| **Required correction** | Phase 3 roadmap must explicitly include individual ministerial censure as a distinct gameplay action from a full executive confidence motion. |
| **Tests** | Phase 3 implementation must test: censure passes → minister dismissed; censure fails → minister retained; President may pre-empt by dismissing minister before vote resolves. |
| **Status** | **OPEN** |

---

## CR-006 — Presidential bill signature and return

| Field | Detail |
|---|---|
| **Source** | Terena constitutional canon (presidential system) — the President must sign or return (veto) bills passed by the Assembly. Returned bills may be reconsidered by the Assembly. |
| **MP Implementation** | No Phase 3 code. Original roadmap Phase 3 described no bill signature step — bills in the roadmap go directly from Assembly vote to enacted. |
| **Discrepancy** | Bill lifecycle in original roadmap skips the constitutional presidential signature/veto step. |
| **Required correction** | Phase 3 (or Phase 2C if bill lifecycle is implemented there) must include a presidential signature stage after Assembly vote: President signs → enacted; President returns → Assembly reconsideration window. |
| **Tests** | Phase 3: test bill state machine includes `awaiting_signature`, `signed`, `returned`, `reconsidered`, `enacted_after_reconsideration`. |
| **Status** | **OPEN** |

---

## CR-007 — Constitutional Court judicial confirmation

| Field | Detail |
|---|---|
| **Source** | MULTIPLAYER_GAME_DESIGN.md §10 — The Constitutional Court adjudicates disputes. Bench composition matters. Presidential system implies Presidential nomination of justices (subject to Assembly confirmation per standard Terena constitutional model). |
| **MP Implementation** | No Phase 3 code. Phase 3 roadmap had no reference to Court confirmation. §10 is marked "Later Expansion." |
| **Discrepancy** | Phase 3 planning omitted the Court even as a placeholder. Presidential nomination power over Court justices is a significant Phase 3 gameplay element that should at least be noted. |
| **Required correction** | Phase 3 roadmap should include a placeholder noting that Constitutional Court seat confirmation (Presidential nomination + Assembly confirmation) is in scope for Phase 3 or Phase 5+. The Phase 5+ table should be updated accordingly. |
| **Tests** | Later expansion — no tests required until Phase 3/5+ implementation begins. |
| **Status** | **OPEN** |

---

## CR-008 — Presidential assumption date (January 20)

| Field | Detail |
|---|---|
| **Source** | Terena canonical calendar — the President formally assumes office on **January 20** of the year following their election. |
| **MP Implementation** | `WORLD_CONFIG` and all calendar initialisation code contain no reference to this date. The tick engine has no anchor for presidential handover timing. |
| **Discrepancy** | Presidential handover anchor date absent from configuration and calendar model. |
| **Required correction** | Add `presidentialAssumptionMonth: 1` and `presidentialAssumptionDay: 20` to `WORLD_CONFIG.institutions` or a dedicated `WORLD_CONFIG.constitution` block. Calendar initialisation for in-game presidential terms should use this anchor. |
| **Tests** | Add unit test: given a presidential election result month, `nextPresidentialAssumption(electionMonth)` returns the correct January 20 date. |
| **Status** | **OPEN** |

---

## CR-009 — 420 Assembly seats / 48 STV constituencies

| Field | Detail |
|---|---|
| **Source** | PROJECT_MASTER_BIBLE.md §2 — "48 constituencies … 420 seat National Assembly, elected by STV." These are locked canon constants. |
| **MP Implementation** | Correctly stated in all prose documents. The STV election logic and seed data use these values. However, no assertion-level unit test confirms that `sim-core` constants, `WORLD_CONFIG`, and seed data agree on these figures. |
| **Discrepancy** | No automated guard against accidental drift between the canonical constants and their instantiation in code. |
| **Required correction** | Add two assertion-level constants or tests in `sim-core` or `content`: `ASSEMBLY_SEATS === 420` and `CONSTITUENCY_COUNT === 48`. Export these from `WORLD_CONFIG` or a separate `TERENA_CONSTANTS` block. |
| **Tests** | Add `world-config.test.ts` or extend `time.test.ts`: `expect(WORLD_CONFIG.institutions.assemblySeats).toBe(420)`, `expect(WORLD_CONFIG.institutions.constituencyCount).toBe(48)`. **Needed.** |
| **Status** | **OPEN** |

---

## CR-010 — Time mapping: presidential term vs Assembly term (distinct)

| Field | Detail |
|---|---|
| **Source** | Canon: 5-year presidential term, 4-year Assembly term. Playtest: 1 real day = 1 in-game month. |
| **MP Implementation** | `WORLD_CONFIG` and all documentation treat the presidential term as the primary cycle reference. Assembly term is not separately documented. |
| **Discrepancy** | Under the 1-day=1-month mapping: **presidential term = 60 real days** (5 years × 12 months); **Assembly term = 48 real days** (4 years × 12 months). These are **different durations** and must both be explicitly stated. Current documentation uses "48 real days" everywhere and conflates Assembly and presidential calendars. |
| **Required correction** | `WORLD_CONFIG.simulation` should include both `presidentialTermYears: 5` (→ 60 ticks) and an explicit note that Assembly term is 4 years (→ 48 ticks). `describeTimeMapping()` should output both. OD-011 must reflect both figures. |
| **Tests** | `time.test.ts` should assert both values explicitly once `assemblyTermYears` is added. |
| **Status** | **IN_PROGRESS** — `presidentialTermYears` corrected to 5; Assembly constant addition is **OPEN** per CR-002. |

---

## Reconciliation summary

| ID | Rule | Status |
|---|---|---|
| CR-001 | Presidential term 5 years → 60 ticks | IN_PROGRESS |
| CR-002 | Assembly term 4 years → 48 ticks (constant needed) | OPEN |
| CR-003 | No PM / presidential executive (roadmap correction) | IN_PROGRESS |
| CR-004 | Presidential appointment of ministers (TURN_ENGINE_DESIGN fix) | OPEN |
| CR-005 | Individual ministerial censure (Phase 3 scope) | OPEN |
| CR-006 | Presidential bill signature/veto (Phase 3 scope) | OPEN |
| CR-007 | Constitutional Court confirmation placeholder | OPEN |
| CR-008 | January 20 presidential assumption date | OPEN |
| CR-009 | 420 seats / 48 constituencies — assertion tests needed | OPEN |
| CR-010 | Dual time mapping (presidential 60 / Assembly 48) explicit | IN_PROGRESS |

---

*This document is the governing record for canon compliance. Update status fields as corrections are applied and verified.*
