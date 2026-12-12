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
- **Inactivity tiers 1–2:** NPC shadow for absent players.
- **NPC population:** full 420 Assembly seats + major offices filled by NPC seed from legacy data.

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

## Phase 2 — Active Campaigns and Legislature

### Objective
Human players can actively campaign for election, win seats, and participate in Assembly votes. The game loop is closed: campaign → election → office → legislate → next election.

### Gameplay Delivered
- **Campaign actions:** canvassing, rally events, media appearances. Each costs action points; tick-resolved effects on electorate opinion model.
- **Action point system:** per-tick limits by office (backbencher: 3, frontbench: 4, minister: 4, PM/President: 5, out-of-office: 2).
- **Electorate opinion model:** expanded — local issues, campaign momentum, media sentiment, national events.
- **Bill lifecycle:** introduce → first reading → committee → second reading → vote → enacted/failed.
- **Assembly voting:** 24-hour open vote window; human players vote via UI; NPCs vote per whip/ideology.
- **Whip system:** party whip sets binding/advisory instruction; compliance tracked; rebellion score.
- **Faction creation:** minimum 3 members; joint statements; endorsement of internal candidates.
- **Party leadership elections:** triggered by resignation or no-confidence; campaign phase + vote phase.
- **Vote of no confidence:** any Assembly member may table; resolved at next tick.
- **Out-of-office play loop (MVP):** party staff roles, spokesperson actions, member lobbying, statement campaigns.
- **Mentor NPC for new players:** assigned for first two election cycles; contextual tooltips.

### Backend / Infrastructure
- Campaign action command types in `sim-core`.
- Electorate model: constituency-level ideology distribution + issue salience + campaign effect accumulator.
- Election campaign window: 5–7 real days with per-day tick during campaign period (may require variable cadence — see OD-010 and [TURN_ENGINE_DESIGN.md §5](TURN_ENGINE_DESIGN.md)).
- STV full count run server-side in sim worker; output: elected candidates per constituency.
- RCV (IRV) full count for presidential elections.
- Bill status machine server-side; vote window scheduling.
- Whip broadcast: SSE push to all party members when whip instruction issued.
- Rebellion score tracking in `politicians` table.
- Faction table in DB; joint statement as a first-class content type.

### UI / Visual Polish
- Campaign action panel: submit canvass, rally, media appearance with constituency/region selector.
- Action point usage indicator (turns remaining this tick).
- Assembly vote UI: open/closed window, your vote, running tally, whip instruction indicator.
- Electorate poll display: smoothed poll with margin of error; no raw ground truth shown.
- Faction management screen.
- Bill detail page: readings status, committee referral, vote record.
- Election results broadcast screen (see [VISUAL_REFERENCE_STUDY.md](VISUAL_REFERENCE_STUDY.md) broadcast design patterns).
- Electoral map: political overlay updates after each election.

### Performance Measurement
- Election results screen cold load < 100 KB (heavy data, but mostly text).
- Electoral map initial load < 150 KB (geometry cached; only colour overlay transmitted).
- Post-tick SSE notification delivery latency < 2 s measured in integration test.
- Sim worker tick time at 420 NPCs + 50 human players < 30 seconds wall-clock.

### QA
- Vitest: campaign effect model tests; STV full count edge cases (ported from `elections.hardening.test.ts`); bill status machine transitions.
- NPC regression suite: given identical seed state, NPC action selection is deterministic.
- Playwright E2E: full campaign cycle — submit canvass action → tick fires → electorate opinion changes → election resolves → character elected.
- Visual QA: all Phase 2 screens at four breakpoints; election results screen in populated and empty states.
- Load test: 500 simultaneous campaign action submissions before tick fires.

### Exit Criteria for Phase 2
- [ ] At least one human player can campaign and win an Assembly seat against NPC competition.
- [ ] Bill lifecycle completes end-to-end (introduce → vote → enacted).
- [ ] Electoral map updates correctly after election.
- [ ] All Phase 2 Vitest tests pass, including hardening tests ported from legacy.
- [ ] All new screens pass visual QA.

---

## Phase 3 — Government, Coalitions, and Executive Play

### Objective
Human players can form governments, hold cabinet posts, and experience the full executive gameplay loop including coalition negotiation, ministerial actions, and vote of no confidence.

### Gameplay Delivered
- **Government formation:** President nominates PM (human or NPC); PM forms cabinet from Assembly members.
- **Coalition negotiation:** structured proposal/counter-proposal; agreement document with policy commitments; ratified by parliamentary groups.
- **Ministerial actions:** per-tick policy lever adjustments within budget and coalition agreement constraints.
- **Government programme:** legislative agenda set by coalition agreement; tracked against enacted bills.
- **Vote of no confidence:** full flow — table, debate window (24 h), vote, government falls.
- **Cabinet appointment / dismissal:** PM can appoint/dismiss ministers; triggers SSE notification to affected players.
- **NPC shadow PM:** if no human is PM, coalition formation and cabinet composition are simulated.
- **Player reclaim flow:** dormant character re-activation; major-office deferral logic.

### Backend / Infrastructure
- Government formation workflow: state machine (pending → forming → governing → fallen).
- Coalition agreement as a structured document in DB (policy commitments, cabinet allocations, ratification votes).
- Ministerial policy lever table: `minister_actions` recording each adjustment and its effect on policy state vector.
- Policy state vector: tracks Terena's position on 8–12 policy dimensions; updated each tick by enacted legislation and ministerial actions.
- Cabinet appointment: immediate command (not tick-resolved); triggers notifications.
- Confidence motion: scheduled for next tick after tabling; vote window 24 h.

### UI / Visual Polish
- Coalition negotiation workspace: message thread + proposal document editor.
- Cabinet display: ministerial portraits with portfolio labels; real-time update on appointment/dismissal.
- Government programme tracker: coalition commitments vs enacted bills.
- Ministerial action panel (ministers only): available policy levers with current/proposed values.
- Policy state dashboard: Terena's position on key dimensions (shown as descriptive ranges, not raw numbers).

### Performance Measurement
- Coalition workspace initial load < 50 KB.
- Cabinet display with 20 ministers: portrait grid loads within LCP budget (portraits served from CDN, lazy loaded below fold).
- Policy state dashboard: computed server-side; response < 20 KB.

### QA
- Vitest: government formation state machine; coalition ratification logic; confidence motion resolution; policy vector update.
- Playwright E2E: PM character forms coalition → appoints cabinet → ministers take actions → confidence motion fails → government survives.
- Visual QA: cabinet display at all breakpoints with 0, 5, 10, and 20 ministers (empty/populated states).

### Exit Criteria for Phase 3
- [ ] A human PM can form a coalition government and govern for at least one full legislative term in staging.
- [ ] Vote of no confidence resolves correctly and triggers new government formation.
- [ ] All Phase 3 tests pass.
- [ ] Cabinet display passes visual QA in all portrait population states.

---

## Phase 4 — Social Layer, Moderation, and Polish

### Objective
Communications, moderation, and player experience polish. The game is feature-complete for a closed beta.

### Gameplay Delivered
- **Group messaging threads:** up to 20 participants; coalition negotiation, faction coordination.
- **Public statement press conference format** (richer than single statement; supports a question-and-answer thread).
- **Report system:** any player can report content; moderation queue with accept/reject/escalate.
- **Moderation actions:** content removal, character suspension (NPC shadow), account ban.
- **Duplicate account heuristics:** IP/fingerprint flagging; soft-ban on re-registration.
- **Full inactivity tier 3 (Dormant):** automated succession offer email; NPC mode if no response.
- **Email notifications:** opt-in; tick summary, election results, vote windows, messages.
- **Appeals flow:** simple form; async human moderator review.
- **New player onboarding improvements:** in-game tutorial moments surfaced via political inbox drawer.

### Backend / Infrastructure
- Group thread model in DB (threads → participants → messages).
- Report queue: `reports` table with content_type, content_id, reporter_id, reason, status.
- Moderation action log: immutable audit record of every moderator action.
- Dormant player email: scheduled job runs daily; sends succession notification at 30-day threshold; sets NPC mode at 37-day threshold.
- Email provider provisioned (see OD-004).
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
- Vitest: duplicate account detection logic; report queue state machine; dormant succession trigger.
- Playwright E2E: full moderation flow — post statement → report it → moderator reviews → content removed.
- Visual QA: full responsive pass; all screens at all four breakpoints.
- Security: CSRF protection, rate limiting, auth session expiry.

### Exit Criteria for Phase 4
- [ ] All user-generated content has a functional report path.
- [ ] Duplicate account heuristics tested against test fixture set.
- [ ] All screens pass full responsive visual QA.
- [ ] Closed beta readiness review passed by human stakeholder.

---

## Phase 5 — Closed Beta and Hardening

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

## Phase 5+ — Later Expansions

These features are designed but explicitly deferred. Each is its own vertical slice when prioritised.

| Feature | Design Reference | Phase |
|---|---|---|
| Constitutional Court | [MULTIPLAYER_GAME_DESIGN.md §10](MULTIPLAYER_GAME_DESIGN.md) | Post-beta |
| Provinces and local government | [MULTIPLAYER_GAME_DESIGN.md §11](MULTIPLAYER_GAME_DESIGN.md) | Post-beta |
| Senate (if added to canon) | [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md) | Post-beta |
| Advanced NPC personality modelling (LLM narrative moments) | [TURN_ENGINE_DESIGN.md §7](TURN_ENGINE_DESIGN.md) | Post-beta |
| Faction funds and formal rebellion mechanics | [MULTIPLAYER_GAME_DESIGN.md §5.3](MULTIPLAYER_GAME_DESIGN.md) | Post-beta |
| Press conference / media interview system | [MULTIPLAYER_GAME_DESIGN.md §6.2](MULTIPLAYER_GAME_DESIGN.md) | Post-beta |
| Animated portraits / higher-resolution variants | [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md) | Post-beta |
| Economic simulation layer | [LEGACY_REUSE_AUDIT.md §8](LEGACY_REUSE_AUDIT.md) | Post-beta |
| Public API for third-party election trackers | — | Post-beta |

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
