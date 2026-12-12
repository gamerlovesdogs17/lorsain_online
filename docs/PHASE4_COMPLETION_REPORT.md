# Phase 4 Completion Report — Player Experience, Population, Comms, Moderation & Polish

> Date: **2026-12-12**  
> Scope: Phase 3 corrections + social layer, NPC population foundation, national Assembly cycle, onboarding, secondary admin  
> Phase 5 / external testers / infrastructure purchase: **not started**  
> Hosting constraint: **≤ $25/mo · Render-only · invite-only** (reference ~$20.55)

---

## Executive summary

Phase 4 completes closed-beta feature readiness for the invite-only Terena community: ballot-based ministerial censure and Court confirmation, in-game presidential calendar assumption, authenticated executive HTTP lifecycle, national Assembly STV cycle scheduling, NPC population management (soft ~530; humans never→NPC), group/party/coalition communications + notifications, reports/appeals/account deletion, contextual Terena onboarding, and a thin secondary admin panel — with representative constrained benches and Concept D visual QA across four breakpoints.

---

## Classification legend

| Class | Meaning |
|---|---|
| **PASS** | Implemented, tested, evidence captured |
| **FAIL** | Required outcome not met |
| **BLOCKED** | Cannot complete without external stakeholder action |
| **DEFERRED** | Intentionally postponed with rationale |

---

## Phase 3 corrections (in-scope)

| # | Item | Class | Evidence |
|---|---|---|---|
| 1 | Ballot-based ministerial censure / Court confirmation (no invented tallies) | **PASS** | `institutional_votes` + ballots; `/api/executive/censure` rejects `action=resolve` with 403; e2e `censure_invent_forbidden` |
| 2 | Presidential assumption uses in-game dates | **PASS** | `assumedGameDate` vs `world_state.game_date`; worker `applyDuePresidentialAssumptions` |
| 3 | Authenticated executive HTTP / browser lifecycle | **PASS** | `scripts/e2e-executive-http.mjs` → `docs/qa/phase4/executive-http.json` (**PASS**) |
| 4 | CR-002 / CR-009 / CR-010 reconciled | **PASS** | `WORLD_CONFIG` assembly 420 / constituencies 48 / dual term ticks asserted |
| 5 | Concept D preserved | **PASS** | Chamber + executive Concept D screenshots; no competing shell redesign |

---

## Feature checklist

| # | Feature | Class | Evidence |
|---|---|---|---|
| 1 | NPC population foundation (~530 soft target) | **PASS** | `population-authoritative.ts`; migration `0009`; `population.integrity.test.ts` (10) |
| 2 | Humans never become NPCs | **PASS** | Trigger + service helpers; deletion/ban/retire paths call `onHumanCharacterRetired` |
| 3 | Reserve on human create / restore on retire | **PASS** | Integrity tests; concurrent create serialization |
| 4 | Group messaging threads (≤20) | **PASS** | `message_threads` + participants + `thread_messages`; `/messages/threads`; communications integrity |
| 5 | Party / coalition / press thread kinds | **PASS** | `THREAD_KINDS`; `createPressConference`; party/coalition fields |
| 6 | Notifications + shell bell | **PASS** | `notifications` table; `/api/notifications`; `NotificationBell` in GameShell |
| 7 | Report path for UGC | **PASS** | `fileReport`; `ReportButton`; portrait queue retained |
| 8 | Moderation actions / sanctions / appeals | **PASS** | `moderation-authoritative.ts`; `/appeals`; admin appeals UI |
| 9 | Duplicate registration heuristics | **PASS** | `registration_fingerprints`; soft-flag detection test |
| 10 | Account deletion (GDPR-style, retire-not-NPC) | **PASS** | `/api/account/delete`; settings UI; SECURITY doc supersession |
| 11 | Settings: email prefs + data-saving | **PASS** | `/settings`; `accounts.settings` JSON |
| 12 | New player onboarding (non-modal) | **PASS** | `TerenaGuide` on `/create` + `/agenda` (unelected variant) |
| 13 | National Assembly election cycle | **PASS** | `scheduleNationalAssemblyGeneralElection` (48 constituencies); admin schedule UI; integrity test |
| 14 | Secondary admin panel | **PASS** | `/admin` (bootstrap + dashboard + reports + appeals + invites + audit) |
| 15 | Email provider provisioning | **DEFERRED** | Invite-only skips outbound email (OD-004); prefs stored for later |
| 16 | Inactivity notice/retire jobs (7/30 days) | **DEFERRED** | Constants + population hooks present; scheduled jobs not Phase 4 deliverable |
| 17 | Playwright full moderation E2E (post→report→remove) | **DEFERRED** | Service + API paths covered; browser moderation flow not automated this pass |
| 18 | Courts adjudication beyond confirmation | **DEFERRED** | Phase 5+ per Phase 3 report |

---

## Infrastructure & scale

| Item | Class | Notes |
|---|---|---|
| ≤ $25/mo Render-only | **PASS** | Reference ~$20.55; no purchase |
| Invite-only auth | **PASS** | `AUTH_MODE=invite` production default; local e2e used `AUTH_DEV_AUTO_VERIFY` |
| Do not purchase infra | **PASS** | Nothing provisioned |
| No external testers | **PASS** | Local only |
| Constrained benches | **PASS** | `docs/qa/phase4/constrained-bench.json` + `CONSTRAINED_BENCH.md` |
| DB size (local) | **PASS** | ~21 MB |
| HTTP TTFB samples | **PASS** | `/executive`, `/elections`, `/assembly`, `/create`, `/login` all &lt; 1 s local |

---

## Visual / QA

| Item | Class | Notes |
|---|---|---|
| Responsive screenshots (390 / 834 / 1024 / 1440) | **PASS** | 36 route×viewport PNGs + index under `docs/qa/phase4/screenshots/` |
| Routes covered | **PASS** | create, agenda, elections, messages, executive, cabinet, ministry-finance, assembly, login |
| Onboarding CSS | **PASS** | `.lo-onboard*` in `shell.css` |
| Concept D continuity | **PASS** | Existing chamber/executive visual language retained |

---

## Tests

| Suite | Class | Count |
|---|---|---|
| executive.integrity | **PASS** | included in 30 |
| population.integrity | **PASS** | 10 |
| national-assembly-elections.integrity | **PASS** | 1 |
| communications.integrity | **PASS** | 5 |
| moderation.integrity | **PASS** | 4 |
| admin.integrity | **PASS** | 5 |
| e2e-executive-http | **PASS** | register → create → censure invent forbidden → executive pages |

**Aggregate this pass:** 30 vitest + executive HTTP e2e **PASS**.

---

## Migrations

| Tag | Purpose |
|---|---|
| `0008_phase4_institutional_votes` | Ballot-based institutional votes |
| `0009_phase4_population` | Activity / reserve population columns + triggers |
| `0010_phase4_comms_moderation` | Threads, appeals, fingerprints, sanctions, account deletion columns |

---

## Stakeholder locks preserved

- Soft active population **~530**; humans **never** become NPCs.
- **Concept D** institutional presentation retained.
- **$25/mo Render-only**; no purchase; no Phase 5; no external testers.
- Admin panel kept **secondary** (thin `/admin`).

---

## Exit criteria (roadmap)

| Criterion | Class |
|---|---|
| Population foundation: human never→NPC; reserve/restore; protected officeholders | **PASS** |
| All UGC has functional report path | **PASS** (portrait, message, thread_message, statement, reply, bio) |
| Duplicate account heuristics tested | **PASS** |
| Full responsive visual QA | **PASS** (representative route set × 4 breakpoints) |
| Closed beta readiness review by human stakeholder | **BLOCKED** — awaiting stakeholder sign-off |

---

## Open / deferred (non-blocking for local Phase 4)

1. Outbound email transport (invite-only community does not require it).
2. Automated inactivity jobs — Phase 5A worker hooks (`processInactivityNotices` / `processInactivityRetirements`).
3. Full Playwright moderation journey automation.
4. Stakeholder closed-beta readiness review (**required before Phase 5**).

---

## Verdict

**Local Phase 4: PASS** — ready for stakeholder review.  
Do **not** begin Phase 5, purchase infrastructure, or invite external testers until approved.
