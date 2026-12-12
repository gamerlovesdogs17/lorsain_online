# Implementation Roadmap — Lorsain Online

> **Phase 0 Planning Document**  
> Status: Draft | Last updated: December 2026  
> Related: [PROJECT_MASTER_BIBLE.md](PROJECT_MASTER_BIBLE.md) · [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) · [TESTING_STRATEGY.md](TESTING_STRATEGY.md) · [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md)

Each phase is a **vertical slice**: it touches gameplay design, backend implementation, UI polish, performance measurement, and QA. No phase is "just backend" or "just UI." A phase is complete only when all five dimensions pass their exit criteria.

---

## Phase 0 — Discovery and Planning *(current)*

### Objective
Produce all planning deliverables needed to begin implementation with confidence. No application code is written.

### Gameplay
- Define and lock the five multiplayer principles (see [PROJECT_MASTER_BIBLE.md §3](PROJECT_MASTER_BIBLE.md)).
- Design the full game loop: character creation → elections → legislature → executive → inactivity → succession.
- Define NPC filling principle: every institutional role not held by a human is held by an NPC; the simulation never waits.
- Document action economy, tick cadence options, and in-game time mapping.

### Backend / Architecture
- Select stack (Next.js 15, PostgreSQL 16, Drizzle, Zod, Vitest, Playwright). **Locked.**
- Design database schema: accounts, politicians, parties, elections, votes, bills, messages, notifications, audit log.
- Design server-authoritative command model and hybrid tick engine.
- Classify all legacy systems (import / adapt / reconstruct / obsolete) in the reuse audit.
- Document hosting options and cost model at three player tiers.

### UI / Visual
- Conduct visual reference study across political games and editorial media.
- Produce three interactive visual direction prototypes (Concepts A, B, C) in `prototypes/`.
- Document design system tokens, screen inventory, and UX architecture.
- **Exit gate:** Visual direction decision (A, B, or C) made by human stakeholder. **Blocking Phase 1.**

### Performance Measurement
- Define hard performance budgets: JS < 200 KB, portrait < 40 KB, LCP < 2.5 s.
- Document bandwidth model at 100/1K/10K players.
- Define CI performance gates (bundle size, Lighthouse CI, API response size).

### QA
- Document testing strategy (Vitest, Playwright, integration, determinism).
- Document visual QA strategy (four breakpoints, populated/empty, portrait states).
- Document performance QA strategy (cold/warm/navigation, Lighthouse, network profiling).

### Exit Criteria for Phase 0
- [ ] All 21 planning docs complete and cross-linked.
- [ ] Visual direction prototypes reviewed by human stakeholder.
- [ ] Visual direction decision (A/B/C) made.
- [ ] All `OPEN` decisions in [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md) reviewed; at minimum OD-VA1 (visual direction) resolved.
- [ ] Human sign-off on [PHASE0_REVIEW_BRIEF.md](PHASE0_REVIEW_BRIEF.md).

---

## Phase 1 — Playable Foundation

> **Prerequisite:** Visual direction decision from Phase 0.

### Objective
A deployed application where a small group of testers can register, create politicians, and experience a first election cycle. All institutions exist; most are NPC-filled.

### Gameplay Delivered
- Account registration with email verification.
- Character creation: name, constituency, party, background archetype, starting attributes.
- **Portrait upload:** client compress → server re-encode to three WebP variants → moderation queue → CDN delivery. NPC CSS/SVG placeholders for all non-human politicians.
- **Party mechanics:** membership, platform view, whip communications.
- **48-constituency electoral map:** display only (no campaign actions yet).
- **STV Assembly election (one cycle):** NPC-only initial election to populate the Assembly. Human players can stand as candidates.
- **RCV Presidential election (one cycle):** same.
- **Electorate simulation (simplified):** ideology distribution per constituency; NPCs vote per model; human candidates visible in poll snapshots.
- **Private messaging:** direct messages between any two accounts.
- **Public statements:** post to feed; endorsement.
- **Inactivity tiers 1–2 (historical):** early docs described NPC shadow for absent players. **Superseded in Phase 4** — see [NPC_POPULATION_MANAGEMENT.md](NPC_POPULATION_MANAGEMENT.md). Humans are never NPC-controlled.
- **NPC population:** full 420 Assembly seats + major offices filled by NPC seed from legacy data; live roster managed toward ~530 active figures in Phase 4.

### Backend / Infrastructure
- Monorepo scaffolded: `packages/types`, `packages/sim-core`, `packages/db`, `apps/web`, `apps/sim-worker`.
- PostgreSQL database provisioned on chosen hosting vendor (see OD-001).
- Drizzle schema matches [DATABASE_DESIGN.md](DATABASE_DESIGN.md); first migrations committed.
- Sim worker: daily tick processes NPC actions, advances in-game calendar, resolves elections.
- SSE endpoint: single persistent connection per client; pushes tick summaries and notifications.
- Object storage provisioned (see OD-002); portrait upload pipeline functional end-to-end.
- Auth: email + password with verified email; session tokens.
- Command API: `POST /api/commands` with Zod validation, permission check, idempotency key.
- Moderation: portrait queue visible to admin; content filter on statements and bios.
- Seed script: imports Terena starting scenario from legacy JSON files.

### UI / Visual Polish
- Apply chosen design system tokens (palette, typography, spacing) to all Phase 1 screens.
- **Screen set for Phase 1:**
  - Home / dashboard (player character summary, latest tick events, pending actions).
  - Politician profile (own character + other politicians).
  - Party page (platform, membership roster).
  - National Assembly view (seat composition, bill queue, vote record).
  - Electoral map (read-only: constituency outlines, seat assignments, party colours).
  - Message inbox and thread.
  - Public statement feed.
  - Portrait upload flow.
  - Admin: portrait moderation queue.
- All screens implement role-contextual navigation (server provides player role context in session payload).
- Political inbox drawer: surfaces urgent actions (open vote window, election announced, message received).
- Mobile viewport supported at 390 × 844 (key breakpoint; full layout at 1440 × 900).

### Performance Measurement
- Establish baseline Lighthouse CI scores on all Phase 1 screens.
- Record cold load bytes and request count per screen.
- Confirm JS bundle < 200 KB compressed before first deployment.
- Portrait pipeline: assert all three WebP variants within file size budget in CI.
- API response time: p50 < 100 ms, p95 < 500 ms for all Phase 1 endpoints.

### QA
- Vitest unit tests for all `sim-core` rule functions ported from legacy (election math, NPC scoring, tick logic).
- Determinism test: same tick inputs → same outputs (seed-pinned).
- Playwright E2E: registration → character creation → portrait upload → statement post → view Assembly.
- Visual QA: Playwright screenshots at all four breakpoints for all Phase 1 screens; diff against reference captures.
- Integration test: tick worker processes 420 NPC decisions and resolves a full STV election end-to-end.
- Load test: k6 at simulated 100 concurrent users during post-tick state refresh.

### Exit Criteria for Phase 1
- [ ] A first full election cycle completes without error (NPC-dominant, some human candidates).
- [ ] Portrait upload → moderation → CDN delivery works end-to-end.
- [ ] All Phase 1 screens pass visual QA at all four breakpoints.
- [ ] JS bundle < 200 KB. All Lighthouse CI scores in "Good" range (LCP < 2.5 s, INP < 200 ms, CLS < 0.1).
- [ ] All Phase 1 sim-core unit tests pass. Determinism test passes.
- [ ] At least 5 test accounts complete the full onboarding flow in a staging environment.

---

## Phase 2A — Election MVP *(Delivered — 2026-12-11)*

### Objective
Human players can register, create politicians, campaign, and participate in a complete Assembly STV election cycle. The first multiplayer game loop closes: party → campaign → election → office. Visual identity: Concept D.

### Status
**Conditionally accepted** by independent review (2026-12-11). See [PHASE2_INDEPENDENT_REVIEW.md](PHASE2_INDEPENDENT_REVIEW.md) for defect register (DEF-001–DEF-016) and acceptance conditions.

### Gameplay Delivered
- **Campaign actions:** canvassing, rally events, media appearances. Each costs action points; tick-resolved effects on electorate opinion model.
- **Action point system:** 5 standard actions per tick (flat MVP; office-scaled tables deferred to playtest).
- **Electorate opinion model:** constituency-level ideology + campaign momentum + diminishing returns.
- **STV Assembly election (one-constituency MVP):** full count pipeline in `sim-core`; filing → campaign → poll → resolve → office → history.
- **Party mechanics:** membership, leadership contests, vacancies, permissions, independents non-joinable.
- **Communications:** threads, read/reply, pagination, IC/OOC, blocks, mute, report hooks.
- **Public / party statements:** endorsed; party channel gated by `issue_party_comms`.
- **Endorsements and alliances:** no artificial human friendship scores.
- **Hidden electorate:** not exposed via any client HTTP endpoint.
- **Out-of-office play loop (MVP):** party staff roles, spokesperson actions, member lobbying.
- **Concept D UI:** party, messages, profile, campaign, elections, home — Concept D shell applied across all screens.

### Backend / Infrastructure Delivered
- Campaign action commands in `sim-core`; electorate model; STV + RCV counts server-side in worker.
- Worker scheduling and deadline recovery; manual tick support.
- Phase 2 migrations: `0002_phase2_actions.sql`, `0003_phase2_communications.sql`, `0004_phase2_politics.sql`.
- Central config: `WORLD_CONFIG` tick cadence, action economy, campaign windows.

### Exit Criteria — PASSED (local/technical)
- [x] At least one human player can campaign and win an Assembly seat against NPC competition.
- [x] Electoral map visible; seat transition recorded.
- [x] All Phase 2A Vitest tests pass (content 13/13, sim-core 20/20, db 10/10, web 8/8).
- [x] All Phase 2A screens pass visual QA at five viewports.
- [x] Hidden electorate leak test: PASS.

### Blocked (not Phase 2A scope)
- External email (Resend): BLOCKED — pre-alpha gate.
- Hosting / staging: DEFERRED.
- External tester invites: BLOCKED — requires explicit stakeholder authorisation.

---

## Phase 2B — Canon Integrity + Live Assembly

### Objective
Resolve all Critical and High severity defects from the independent review. Align implementation with the Terena constitutional canon. Deliver a live-read Assembly view (composition, session display) alongside the corrected simulation configuration.

### Gameplay Delivered
- **Canon corrections visible to players:** correct presidential term length in any countdown/timeline UI; dual term display (presidential 60 real days / Assembly 48 real days).
- **Live Assembly composition:** seat count per party, current session display, historical results (read-only until Phase 2C voting).
- **Electoral map updates** after each election result.

### Backend / Infrastructure
- Fix `presidentialTermYears: 5` in `world-config.ts` (DEF-001, CR-001).
- Update `time.test.ts` to assert 60-tick presidential term (DEF-005).
- Add `assemblyTermYears: 4` comment/constant (CR-002).
- Add canonical constants `assemblySeats: 420` and `constituencyCount: 48` to `WORLD_CONFIG` (CR-009).
- Resolve all DEF-001 through DEF-011 documentation corrections.
- Create `docs/CANON_RECONCILIATION.md` (DEF-012).
- Confirm GitHub repository visibility matches stakeholder decision (DEF-016 — stakeholder action).

### UI / Visual Polish
- Electoral map: political colour overlay updates after each election.
- Assembly composition panel: seat counts per party; majority indicator.

### Exit Criteria for Phase 2B
- [x] `presidentialTermYears === 5`; presidential term ticks === 60 (tests pass).
- [x] Worker poll interval separated from daily UTC tick; prod acceleration rejected.
- [x] Shared `resolveElectionAuthoritative` service; admin-only HTTP override.
- [x] Campaign idempotency + atomic action spend.
- [x] Filing-order-invariant candidate support; proportional ballot generation; exact-quota STV fix.
- [x] Canonical 420-seat `assembly_seats` + starting figures seed; live Assembly page.
- [ ] All DEF-001 through DEF-016 resolved or explicitly deferred with owner and date.
- [x] `CANON_RECONCILIATION.md` created; CR-001 presidential term corrected.
- [ ] Live Assembly composition view passes visual QA (populated screenshots).
- [ ] Party nomination enforcement complete (partial — schema present).
- [x] Exact rational STV module + 35 exactness tests (`stv-exact.ts`); historical constituency fixture recount still open.
- [x] Local migrate/seed: 420 occupied Assembly seats verified.

---

## Phase 2C — Legislature

### Objective
Elected Assembly members can introduce and vote on bills. The legislative game loop closes: office → legislate → bill enacted/failed → next term. This is the last sub-phase before Phase 3.

### Gameplay Delivered
- **Bill lifecycle:** introduce → first reading → committee → second reading → vote → **presidential signature** → enacted / returned / reconsidered.
  - Presidential signature stage included per canon (CR-006); NPC President signs or returns if no human President.
- **Assembly voting:** 24-hour open vote window; human players vote via UI; NPCs vote per whip/ideology.
- **Whip system:** party whip sets binding/advisory instruction; compliance tracked; rebellion score.
- **Faction creation:** minimum 3 members; joint statements; endorsement of internal candidates.
- **Party leadership elections:** full member ballot counting UI (Phase 2A opened contests; Phase 2C completes counting UI).
- **Vote of no confidence:** any Assembly member may table; resolved at next tick.
- **Mentor NPC for new players:** assigned for first two election cycles; contextual tooltips.

### Backend / Infrastructure
- Bill status machine server-side; vote window scheduling; presidential signature state.
- Whip broadcast: SSE push to all party members when instruction issued.
- Rebellion score tracking in `politicians` table.
- Faction table in DB; joint statement as first-class content type.

### UI / Visual Polish
- Assembly vote UI: open/closed window, your vote, running tally, whip instruction indicator.
- Electorate poll display: smoothed poll with margin of error; no raw ground truth shown.
- Faction management screen.
- Bill detail page: readings status, committee referral, vote record, presidential signature status.
- Election results broadcast screen (see [VISUAL_REFERENCE_STUDY.md](VISUAL_REFERENCE_STUDY.md) broadcast patterns).

### Performance Measurement
- Election results screen cold load < 100 KB.
- Electoral map initial load < 150 KB (geometry cached; colour overlay only).
- Post-tick SSE notification delivery latency < 2 s.
- Sim worker tick time at 420 NPCs + 50 human players < 30 seconds wall-clock.

### QA
- Vitest: campaign effect model; STV full count edge cases (ported from `elections.hardening.test.ts`); bill status machine transitions; presidential signature state.
- NPC regression suite: given identical seed state, NPC action selection is deterministic.
- Playwright E2E: canvass → tick → electorate changes → election resolves → character elected → introduces bill → Assembly votes → President signs → enacted.
- Visual QA: all Phase 2C screens at four breakpoints; bill detail in populated / empty states.
- Load test: 500 simultaneous campaign action submissions before tick fires.

### Exit Criteria for Phase 2C
- [ ] At least one human player can introduce a bill, see it voted on, and see it enacted (or returned by NPC President).
- [ ] Bill lifecycle state machine passes all Vitest transitions.
- [ ] Electoral map updates correctly after election.
- [ ] All Phase 2B + 2C Vitest tests pass, including hardening tests ported from legacy.
- [ ] All new screens pass visual QA.

---

## Phase 3 — Presidential Executive

> **Important:** Terena is a **presidential system**. There is **no Prime Minister**. The President is directly elected and appoints ministers without parliamentary confidence in those appointments. This phase implements the canonical presidential executive as defined in MULTIPLAYER_GAME_DESIGN.md §9 and CANON_RECONCILIATION.md. Any reference to "PM nomination" or "parliamentary government formation" in earlier versions of this document was erroneous and has been corrected.

### Prerequisite
All Phase 2B and 2C exit criteria must be satisfied. All OPEN items in CANON_RECONCILIATION.md CR-001 through CR-010 must be resolved or explicitly deferred.

### Objective
Human players can hold the presidency, appoint a cabinet, pursue an executive programme, and experience individual ministerial censure, presidential bill signature, and eventual executive transition.

### Gameplay Delivered
- **Presidential executive formation:** elected President (human or NPC) directly appoints ministers from eligible politicians. No PM layer. No parliamentary investiture of the cabinet. “NPC President” means an NPC who holds the office — **not** an NPC impersonating an idle human.
- **National presidential RCV elections:** ranked-choice / instant-runoff national ballot; eligibility, nominations, term limits, January 20 assumption of office, succession / acting presidency.
- **Legislative majority strategy:** President negotiates **coalition or confidence-and-supply agreements** with Assembly groups to advance a legislative programme. Player-driven (or NPC-scripted) — **not** a parliamentary investiture of the executive and **not** a government-wide confidence vote that topples the President.
- **Coalition / supply agreement:** structured proposal/counter-proposal; agreement document with policy commitments; ratified by parliamentary groups (not a government investiture vote).
- **Ministerial actions:** per-tick policy lever adjustments within budget and agreement constraints.
- **Government programme:** legislative agenda tracked against enacted bills.
- **Individual ministerial censure:** any Assembly member may table censure against a **specific minister**. If passed, that minister is dismissed; President may appoint a replacement. **Do not** implement government-wide parliamentary confidence motions or early elections that contradict the presidential constitution.
- **Presidential bill signature / return:** bills from Phase 2C await presidential signature. Human President may sign or return; returned bills may face constitutional override (Phase 2C).
- **Autonomous NPC legislative initiation** and meaningful NPC executive participation (cabinet, presidential decisions when President is NPC).
- **Cabinet appointment / dismissal:** President issues `cabinet_appointment` or `cabinet_dismissal` command — immediate, not tick-resolved; triggers SSE notification to affected players and all Assembly members.
- **Constitutional Court placeholder:** Presidential nomination of Court justices (subject to Assembly confirmation) is in scope for Phase 3 as a gameplay action even if Court adjudication is deferred to Phase 5+.
- **NPC President:** if no human holds the presidency, executive formation and cabinet composition are simulated by the NPC officeholder. Idle humans are not shadowed.
- **Player reclaim flow:** superseded by Phase 4 population rules — retire human on permanent leave; returning player reactivates the original character; offices are not auto-restored.

### Backend / Infrastructure
- Executive formation workflow: state machine (pending → forming → governing → fallen).
- Presidential negotiation workspace: message thread + proposal document for legislative agreements.
- Ministerial policy lever table: `minister_actions` recording each adjustment and its effect on policy state vector.
- Policy state vector: tracks Terena's position on 8–12 policy dimensions; updated each tick by enacted legislation and ministerial actions.
- `cabinet_appointment` / `cabinet_dismissal`: immediate commands, permission guard `role === PRESIDENT`.
- Individual censure motion only (no government-wide confidence motion); scheduled after tabling; vote window aligned to open-vote hours.
- Court nomination: `court_nomination` by President; Assembly confirmation procedure where applicable.
- Presidential assumption date anchor: January 20 (`WORLD_CONFIG.institutions.presidentialAssumptionMonth/Day`).
- Invite-only / Cron-vs-worker hosting constraints: see `HOSTING_AND_COST_MODEL.md` ($25/mo ceiling).

### UI / Visual Polish
- Presidential negotiation workspace: message thread + legislative agreement editor.
- Cabinet display: ministerial portraits with portfolio labels; real-time update on appointment/dismissal.
- Government programme tracker: legislative commitments vs enacted bills.
- Ministerial action panel (ministers only): available policy levers with current/proposed values.
- Policy state dashboard: Terena's position on key dimensions (descriptive ranges, not raw numbers).
- Concept D visual direction applies to all Phase 3 screens.

### Performance Measurement
- Presidential workspace initial load < 50 KB.
- Cabinet display with 20 ministers: portrait grid within LCP budget (CDN, lazy below fold).
- Policy state dashboard: server-side; response < 20 KB.

### QA
- Vitest: presidential RCV; succession; executive appointment guards; individual censure; bill signature; policy/programme updates; NPC executive + legislative initiation.
- Integrated multiplayer executive lifecycle E2E (two humans + NPCs) against real PostgreSQL.
- Playwright/HTTP: President appoints cabinet → minister acts → Assembly tables individual censure (pass and fail paths) → replacement appointment.
- Visual QA: cabinet display at all breakpoints with 0, 5, 10, and 20 ministers.

### Exit Criteria for Phase 3
- [ ] A human President can appoint a cabinet and govern for at least one full legislative term in staging.
- [ ] Individual ministerial censure resolves correctly (both pass and fail paths).
- [ ] Presidential bill signature / veto cycle completes end-to-end.
- [ ] `cabinet_appointment` command rejected if issuer is not President.
- [ ] All Phase 3 tests pass.
- [ ] Cabinet display passes visual QA in all portrait population states.

---

## Phase 4 — Social Layer, Moderation, and Polish

### Objective
Communications, moderation, player experience polish, and **NPC population management foundation**. The game is feature-complete for a closed beta. **Do not start Phase 5. Do not purchase infra.**

### Gameplay Delivered
- **NPC population management (foundation):** soft target ~530 active political figures (humans + active NPCs). Human create/reactivate moves one eligible NPC to **reserve** (not delete). Permanent leave **retires** the human character (`isNpc` stays false) and restores a reserve NPC who does **not** inherit identity or office. Spec: [NPC_POPULATION_MANAGEMENT.md](NPC_POPULATION_MANAGEMENT.md). **NPC-shadow for human characters is removed.**
- **Group messaging threads:** up to 20 participants; coalition negotiation, faction coordination.
- **Public statement press conference format** (richer than single statement; supports a question-and-answer thread).
- **Report system:** any player can report content; moderation queue with accept/reject/escalate.
- **Moderation actions:** content removal, character suspension (**deactivate/retire the human — never NPC takeover**), account ban.
- **Duplicate account heuristics:** IP/fingerprint flagging; soft-ban on re-registration.
- **Inactivity:** logout / temporary inactivity does **not** change population and must **not** impersonate inactive humans. After `inactivityNoticeRealDays` (7) a notice is due; after `inactivityRetirementRealDays` (30) the human character may be retired and a reserve NPC restored. Returning player may reactivate the **original** character (may reserve another NPC); offices are not auto-restored.
- **Email notifications:** opt-in; tick summary, election results, vote windows, messages.
- **Appeals flow:** simple form; async human moderator review.
- **New player onboarding improvements:** in-game tutorial moments surfaced via political inbox drawer.

### Backend / Infrastructure
- Population service: `packages/db/src/services/population-authoritative.ts`; migration `0009_phase4_population.sql`; `WORLD_CONFIG.population`.
- Group thread model in DB (threads → participants → messages).
- Report queue: `reports` table with content_type, content_id, reporter_id, reason, status.
- Moderation action log: immutable audit record of every moderator action.
- Inactivity notice/retirement job (uses population hooks; **does not** set NPC mode on humans).
- Email provider provisioned (see OD-004) — invite-only may skip outbound email.
- IP + device fingerprint stored at registration (hashed); duplicate detection query.

### UI / Visual Polish
- Group thread UI: participant list, message feed, leave thread action.
- Report button on every piece of user-generated content.
- Moderation dashboard (admin only): queue, action panel, audit log view.
- Account settings: email notification preferences, data-saving mode toggle.
- Full responsive polish pass on all screens: 390 × 844, 834 × 1194, 1024 × 768, 1440 × 900.

### Performance Measurement
- Full responsive audit: Playwright network profiling at all four breakpoints; record bytes and requests.
- Idle client bandwidth: confirm SSE open connection generates < 100 B/min of overhead.
- Data-saving mode: confirm portrait images not fetched when enabled; measure bandwidth delta.
- Email delivery latency: tick summary email delivered within 5 minutes of tick completion.

### QA
- Vitest: duplicate account detection logic; report queue state machine; population integrity (human never→NPC; protected officeholders; reserve on create; restore on retire).
- Playwright E2E: full moderation flow — post statement → report it → moderator reviews → content removed.
- Visual QA: full responsive pass; all screens at all four breakpoints.
- Security: CSRF protection, rate limiting, auth session expiry.

### Exit Criteria for Phase 4
- [x] Population foundation: human characters never become NPCs; reserve on create; restore on retire; protected officeholders skipped (see `population.integrity.test.ts`).
- [x] All user-generated content has a functional report path.
- [x] Duplicate account heuristics tested against test fixture set.
- [x] All screens pass full responsive visual QA.
- [ ] Closed beta readiness review passed by human stakeholder.

---

## Phase 5A — Deployment Hardening (local, no purchase)

> Status: **local PASS** — see [PHASE5A_COMPLETION_REPORT.md](PHASE5A_COMPLETION_REPORT.md)  
> Do **not** apply `render.yaml` or invite external testers until stakeholder approval (Phase 5B).

Delivered: production guards, security review, idempotent `pnpm prod:init`, always-on worker Blueprint (~$20.55/mo), health checks, backup docs, honest process benches.

---

## Phase 5B / Phase 5 — Closed Beta and Hardening

### Objective
Open to a small invited cohort. Gather real-world gameplay data. Fix bugs. Harden performance and stability.

### Gameplay
- Full game loop available to beta testers.
- Election campaign windows tuned based on Phase 2–4 prototype data (see OD-010).
- Action economy tuned based on tester feedback (see OD-011).
- NPC personality calibration: ensure NPC politicians are believable, varied, and not trivially defeatable.
- Beta feedback loop: in-game feedback widget → triage → sprint patches.

### Backend / Infrastructure
- Production infrastructure provisioned at chosen hosting vendor.
- CDN provisioned for portraits and static assets.
- Real User Monitoring (RUM): Web Vitals beacon.
- API latency monitoring: p50/p95/p99 per endpoint; alert on p95 > 500 ms.
- Bandwidth monitoring: CDN dashboard egress tracking.
- Automated backup: daily Postgres snapshots; tested restore procedure.
- Zero-downtime deploy path validated.

### UI / Visual Polish
- Bug fixes and polish from beta feedback.
- Loading states and skeleton screens for all data-fetching components.
- Error states: failed command, SSE reconnect, offline indicator.
- Accessibility: semantic HTML, ARIA labels, keyboard navigation for all primary flows.

### Performance Measurement
- Real-user LCP, INP, CLS data from beta cohort (RUM).
- Tick processing time under real beta load.
- CDN cache hit ratio for portraits and geometry.
- Regression comparison against Phase 1 baselines.

### QA
- Full Playwright E2E suite on production environment.
- Visual regression: compare current screenshots against Phase 1 reference captures.
- k6 load test at 500 concurrent users; confirm tick completes within 5 minutes.
- Security penetration test (manual): auth bypass, command injection, rate limit bypass.

### Exit Criteria for Phase 5
- [ ] Beta runs for at least two full in-game election cycles without data loss or critical bugs.
- [ ] Real-user LCP p75 < 2.5 s.
- [ ] No P0 or P1 bugs open.
- [ ] Hosting costs at beta load within model from [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md).

---

## Phase 5C — Pre-launch political depth (complete for RC)

See [PRELAUNCH_LEGACY_PARITY.md](PRELAUNCH_LEGACY_PARITY.md), [PHASE5C_COMPLETION_REPORT.md](PHASE5C_COMPLETION_REPORT.md), and [PRELAUNCH_CHECKLIST.md](PRELAUNCH_CHECKLIST.md). Content packs, issues, voter blocs, polling, party platforms, NPC agents, and certification artifacts land on `master` for owner review. Deploy remains manual; world start remains stakeholder-controlled.

## Phase 5+ — Later Expansions

These features are designed but explicitly deferred. Each is its own vertical slice when prioritised.

| Feature | Design Reference | Phase |
|---|---|---|
| Constitutional Court | [MULTIPLAYER_GAME_DESIGN.md §10](MULTIPLAYER_GAME_DESIGN.md) | Post-beta |
| Provinces and local government | [MULTIPLAYER_GAME_DESIGN.md §11](MULTIPLAYER_GAME_DESIGN.md) | Post-beta |
| Senate (if added to canon) | [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md) | Post-beta |
| Advanced NPC personality modelling (LLM narrative moments) | [TURN_ENGINE_DESIGN.md §7](TURN_ENGINE_DESIGN.md) | Post-beta |
| Faction funds and formal rebellion mechanics | [MULTIPLAYER_GAME_DESIGN.md §5.3](MULTIPLAYER_GAME_DESIGN.md) | Post-beta |
| Animated portraits / higher-resolution variants | [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md) | Post-beta |
| Economic simulation layer depth / crises | [LEGACY_REUSE_AUDIT.md §8](LEGACY_REUSE_AUDIT.md) | Post-beta |
| Public API for third-party election trackers | — | Post-beta |
| Human-run newspapers / player media orgs | [PRELAUNCH_LEGACY_PARITY.md](PRELAUNCH_LEGACY_PARITY.md) | Post-launch consideration |

**Abandoned (not deferred):** original procedural media system (auto-generated articles, outlet narratives, fabricated interviews/press conferences). See [PRELAUNCH_LEGACY_PARITY.md](PRELAUNCH_LEGACY_PARITY.md) §10.

---

## Visual Design and Bandwidth — Phase Connections

Visual design and bandwidth are **not separate tracks**. Each phase requires both to pass exit criteria.

| Phase | Visual milestone | Bandwidth gate |
|---|---|---|
| 0 | Three visual direction prototypes reviewed | Budgets defined |
| 1 → | **Visual direction selected (gate)** | JS < 200 KB; cold load < 500 KB |
| 1 | Design system applied to all screens | Portrait variants within budget |
| 2 | Campaign and election screens polished | Electoral map < 150 KB |
| 3 | Cabinet and coalition screens polished | Coalition workspace < 50 KB |
| 4 | Full responsive pass at four breakpoints | Idle bandwidth confirmed ≈ 0 |
| 5 | Real-user visual regression | Real-user LCP p75 < 2.5 s |

---

*See also: [PROJECT_MASTER_BIBLE.md](PROJECT_MASTER_BIBLE.md) · [TESTING_STRATEGY.md](TESTING_STRATEGY.md) · [VISUAL_QA_STRATEGY.md](VISUAL_QA_STRATEGY.md) · [PERFORMANCE_QA_STRATEGY.md](PERFORMANCE_QA_STRATEGY.md) · [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md)*
