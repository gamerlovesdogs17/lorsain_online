# Phase 2 Independent Review — Lorsain Online

**Review date:** 2026-12-11  
**Scope:** Phase 2 election MVP (parties, messaging, STV election cycle, Concept D UI)  
**Reviewer:** Independent technical/design audit  
**Reference completion report:** [PHASE2_COMPLETION_REPORT.md](PHASE2_COMPLETION_REPORT.md)  
**Reference checkpoint:** [PHASE2_CHECKPOINT.md](PHASE2_CHECKPOINT.md)

---

## Verdict

**CONDITIONALLY ACCEPTED**

The Phase 2 election MVP is accepted as a functional local build suitable for stakeholder review. The technical test suite passes (content 13/13, sim-core 20/20, db 10/10, web 8/8; E2E multiplayer and HTTP suites PASS). Concept D visual identity is correctly applied across all captured viewports.

**Acceptance conditions:**

1. All **Critical** and **High** severity defects (DEF-001 through DEF-005, DEF-010) must be resolved before Phase 2B can be marked complete.
2. **Medium** severity defects (DEF-006 through DEF-011) must be resolved before Phase 2C exits.
3. **Low** and **Info** severity defects (DEF-012 through DEF-016) must be triaged before Phase 3 begins.
4. **No Phase 3 implementation work** may begin until all conditions above are satisfied and explicitly signed off by the stakeholder.
5. **No external testers** may be invited. External tester authorisation requires a separate, explicit stakeholder decision. Resend live delivery remains blocked.

The specific defects driving these conditions are detailed in the table below.

---

## Repository visibility — ⚠️ Stakeholder action required

The stakeholder formally resolved repository visibility as **private during development** (OD-B02, 2026-12-11). However, the independent reviewer accessed the repository as **publicly visible on GitHub**.

> **This report does not alter GitHub settings.** No code changes have been made.  
> The stakeholder must confirm the current GitHub visibility setting and correct it if it has drifted to public. See **DEF-016**.

---

## Defect register — DEF-001 through DEF-016

Severity scale: **Critical** (canon/constitutionally invalid data in production path) · **High** (significant doc/code error affecting gameplay) · **Medium** (documentation inconsistency or orphaned reference) · **Low** (missing artefact or minor gap) · **Info** (advisory / no code change required).

| ID | Severity | File(s) | Description | Status |
|---|---|---|---|---|
| DEF-001 | **Critical** | `packages/content/src/world-config.ts` line 25 | `presidentialTermYears` is `4`. Terena constitution ART_III mandates a **5-year** presidential term. All derived tick counts (currently 48) are therefore wrong. The error propagates to `ticksPerPresidentialTerm`, `describeTimeMapping()`, and any downstream calendar or election scheduling logic. | OPEN |
| DEF-002 | **High** | `docs/IMPLEMENTATION_ROADMAP.md` — Phase 3 | Phase 3 describes "President nominates PM; PM forms cabinet." Terena is a **presidential system with no Prime Minister** (MULTIPLAYER_GAME_DESIGN.md §9.1 is unambiguous). The Phase 3 section must be fully rewritten to describe direct presidential executive formation, ministerial appointment, and individual censure. | OPEN |
| DEF-003 | **High** | `docs/OPEN_DESIGN_DECISIONS.md` — OD-011 | OD-011 records "4-year presidential term ≈ **48 real days**." The correct mapping under ART_III is a **5-year** presidential term ≈ **60 real days** (5 × 12 months/year × 1 tick/month). | OPEN |
| DEF-004 | **High** | `docs/PHASE2_COMPLETION_REPORT.md` — §Central configuration retained | The completion report permanently records "1 in-game month / tick" with the **48-day** term as the canonical playtest figure. This propagates the wrong presidential term into the official project history. | OPEN |
| DEF-005 | **High** | `packages/sim-core/src/time.test.ts` line 19 | Test asserts `presidentialTermTicks() === 48`. Correct canonical value is **60** (5 × 12). The test passes against the wrong config today and will fail silently — or block the correct fix — if `presidentialTermYears` is corrected first. | OPEN |
| DEF-006 | **Medium** | `docs/IMPLEMENTATION_ROADMAP.md` — Phase 2 section | Phase 2 description conflates delivered work (election MVP) with pending work (legislature, canon compliance). The delivered portion should be labelled **Phase 2A**; the pending integrity/canon work **Phase 2B**; the legislature build **Phase 2C**. The boundary between these sub-phases is currently invisible in the document. | OPEN |
| DEF-007 | **Medium** | `packages/content/src/world-config.ts` line 22 | Inline comment reads "1 real day (1 tick) → 1 in-game month → 4-year term ≈ 48 real days." Comment must be corrected to reflect 5-year / 60-day presidential term alongside the 4-year / 48-day Assembly term. | OPEN |
| DEF-008 | **Medium** | `packages/content/src/world-config.ts` line 27 | Derived comment reads "Derived: 4 × 12 = 48 ticks ≈ 48 real days." Must be corrected to "5 × 12 = 60 ticks ≈ 60 real days." | OPEN |
| DEF-009 | **Medium** | `packages/content/src/world-config.ts` — `describeTimeMapping()` | `describeTimeMapping()` constructs its output entirely from `WORLD_CONFIG` values; no independent guard. While fixing DEF-001 will auto-correct the number, the function's return string must be verified post-fix and a test assertion added for the new canonical description. | OPEN |
| DEF-010 | **Medium** | `docs/MULTIPLAYER_GAME_DESIGN.md` §7.1 | §7.1 flags presidential term as "OPEN — **likely 5 years** in-game." The implementation locked to 4 without documented stakeholder sign-off that 5 years is the canonical figure. The OPEN flag in §7.1 must be replaced with a resolution referencing ART_III and this review. | OPEN |
| DEF-011 | **Medium** | `docs/TURN_ENGINE_DESIGN.md` §5 | The §5 options table was not updated after the 1-day=1-month playtest default was adopted. Several rows still reference a "4-year term" without distinguishing the 5-year presidential term from the 4-year Assembly term. The table is a persistent source of confusion. | OPEN |
| DEF-012 | **Low** | *(missing file)* | No `docs/CANON_RECONCILIATION.md` document exists. Canon vs implementation discrepancies are scattered across at least six documents. A single authoritative reconciliation document is required before Phase 3. See canon reconciliation work product accompanying this review. | OPEN |
| DEF-013 | **Low** | `packages/content/src/world-config.ts` · calendar initialisation | The canonical presidential assumption date (**January 20**) is not encoded in `WORLD_CONFIG` or any calendar initialisation code. The tick engine has no anchor for presidential handover timing, which will matter in Phase 3. | OPEN |
| DEF-014 | **Low** | `packages/sim-core/src/` | No assertion-level unit tests confirm the canonical constants of **420 seats** and **48 constituencies**. A mismatch between `WORLD_CONFIG`, seed data, and STV logic would not be caught automatically by the test suite. | OPEN |
| DEF-015 | **Low** | `docs/IMPLEMENTATION_ROADMAP.md` — Phase 3 | Presidential bill **signature/veto**, individual **ministerial censure**, and **Constitutional Court** seat confirmation are canonical Terena institutions (MULTIPLAYER_GAME_DESIGN.md §9.3, §10) but are entirely absent from the original Phase 3 planning content. These must be included in the revised Phase 3 scope. | OPEN |
| DEF-016 | **Info** | *(project metadata / GitHub settings)* | **Repository visibility discrepancy.** Stakeholder formally resolved visibility as private (OD-B02, 2026-12-11). Independent reviewer accessed the repository as publicly visible. No code changes made by the reviewer. Stakeholder must confirm current visibility and correct if necessary. | OPEN |

---

## Items confirmed correct (not defects)

| Item | Finding |
|---|---|
| National Assembly — 420 seats, 48 constituencies | Correctly stated in all prose documents. Code confirmation test absent (see DEF-014). |
| Presidential system — no PM | Correctly stated in MULTIPLAYER_GAME_DESIGN.md §9.1; defect is in roadmap only (DEF-002). |
| STV election mathematics | Ported and validated in `sim-core`; E2E test covers full count pipeline. PASS. |
| Concept D visual identity | Applied correctly across all five viewport sizes; all Phase 2 QA screenshots archived. |
| Assembly term — 4 years | Correct per canon; 4-year / 48-tick mapping is not in dispute. |
| Tick cadence (1 real day = 1 in-game month) | Provisional playtest default correctly adopted; mapping arithmetic is sound once presidential term is corrected. |
| Hidden electorate | Not exposed via any client HTTP endpoint. PASS. |
| Campaign / vote windows (7 real days / 36 real hours) | Correct per OD-013; independent of the presidential term error. |
| Phase 3 start gate | Confirmed: **no Phase 3 code has been written**. |
| External tester invitations | Confirmed: **no external testers have been invited**. Resend live delivery remains blocked. |

---

## Summary of required actions before Phase 3

1. ✅→ Fix `presidentialTermYears` to `5` in `world-config.ts` and all dependent comments (DEF-001, DEF-007, DEF-008).
2. ✅→ Update `time.test.ts` to assert 60-tick presidential term (DEF-005).
3. ✅→ Rewrite Roadmap Phase 3 to canonical presidential executive — no PM (DEF-002, DEF-015).
4. ✅→ Correct OD-011 to 5-year / 60-real-day presidential term (DEF-003).
5. ✅→ Create `docs/CANON_RECONCILIATION.md` (DEF-012).
6. ✅→ Introduce Phase 2A/2B/2C sub-phase structure in roadmap (DEF-006).
7. ⚠️→ Stakeholder: confirm GitHub repository visibility (DEF-016).
8. 📋 Remaining medium/low defects: resolve before Phase 2C exit or Phase 3 start as noted above.
