# Project Master Bible — Lorsain Online

> **Phase 0 Planning Document**  
> Status: Authoritative reference — update only when core direction changes  
> This document is the canonical entry point for the project. All other documents extend it; they do not contradict it.

---

## 1. Project Objective

**Lorsain Online** is a persistent, browser-based multiplayer political simulation set in the **Republic of Terena**, the primary political state in the fictional world of Lorsain. Every human player controls a single politician. That politician inhabits the same institutional fabric as all other players and NPCs: the same constitution, the same 48 constituencies, the same 420-seat National Assembly.

The goal is a game that feels like **inhabiting a political career** — not managing a nation from outside. Players experience wins, coalition betrayals, committee obscurity, and moments of genuine consequence because other real people are making real decisions in the same world.

This is a **ground-up multiplayer rebuild**. It is not a frontend redesign, an architectural continuation, or a port of the original single-player Lorsain application. Code, CSS, and UI patterns from the legacy repo are audited and selectively carried forward (see [LEGACY_REUSE_AUDIT.md](LEGACY_REUSE_AUDIT.md)); the application shell, routing, and persistence layer are built fresh.

---

## 2. Canon Pointers

The world and country bibles live in the **original Lorsain project repository** (the single-player predecessor). They are **not duplicated here**; they are referenced as the canonical source of truth. The online project imports the data as a content pack (see [LEGACY_REUSE_AUDIT.md §1](LEGACY_REUSE_AUDIT.md)).

| Canon Source | Location in Legacy Repo | Reuse Note |
|---|---|---|
| World countries, power tiers, bilateral relations | `data/world_countries.json` | Category 1 — import verbatim |
| World leaders, timeline, institutions | `data/world_leaders.json`, `world_history_timeline.json`, `world_institutions.json` | Category 1 — import verbatim |
| Republic of Terena scenario (all 20+ `terena_*.json`) | `data/terena_*.json` | Category 1 (data) / Category 2 (linkage) |
| Terena constitution | `data/terena_constitution.json` | Category 1 — import verbatim; enforced by sim engine |
| NPC seed roster | `data/terena_starting_figures.json` | Category 1 — bootstrap NPC population |
| Election math algorithms | `packages/sim/src/elections/` | Category 2 — keep algorithms, adapt to server authority |
| Sim engine / command pattern | `packages/sim/src/engine.ts` | Category 2 — adapt for server authority and concurrency |
| NPC agent AI | `packages/sim/src/agents/` | Category 2 — run server-side only |

**Key distinction:** The original Lorsain repo remains the source of *worldbuilding and canonical data*. This repo is the source of *online application code*.

### What is locked (canon, not open to redesign)

- **48 constituencies** for the National Assembly, their approximate population weights, and regional identities.
- **420 seat National Assembly**, elected by STV (Single Transferable Vote).
- **President of Terena**, elected nationally by RCV / Instant-Runoff.
- Major **political parties** (LAB, NU, CR, GRN, RL, PM, IND) and their ideological positioning.
- The **cabinet / Council of Ministers** structure and vote-of-no-confidence procedure.
- Geographic and cultural naming conventions, official languages, historical lore.
- The **five foundational gameplay principles** (see §4 below).

### What is open to design

- Exact starting ideological positions of parties and factional breakdown (must be internally consistent; tunable for playability).
- The provincial/local tier (later expansion — see [MULTIPLAYER_GAME_DESIGN.md §11](MULTIPLAYER_GAME_DESIGN.md)).
- Initial NPC rosters beyond the 30-seed bootstrap.
- All items listed in [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md).

---

## 3. Multiplayer Principles

These five principles govern every design decision. When a feature proposal conflicts with one, the principle wins unless the team explicitly votes to revise the principle.

| # | Principle | Practical meaning |
|---|---|---|
| 1 | **One politician, one player** | No nation-manager view. No controlling multiple characters. Power scales with office, reputation, and relationships — not with how many accounts you can maintain. |
| 2 | **Shared institutional rules** | Humans and NPCs are subject to identical constitutional constraints. The constitution is not flavour text; it is enforced by the simulation engine. No special player-only rules. |
| 3 | **Careers survive defeat** | Losing an election, cabinet post, or party leadership does not end your game. Out-of-office play is designed to be meaningful. |
| 4 | **Imperfect information** | You see what your character would plausibly see. Poll numbers carry margin of error. Party internal votes are secret ballots. The simulation has ground truth; players do not. |
| 5 | **No pay-to-win, no LLM for routine sim** | No premium currency or paid boosts. LLM usage, if any, is reserved for high-cost narrative moments — not routine NPC decisions. All simulation logic is deterministic or pseudo-random, auditable, and consistent. |

---

## 4. Document Map — All Phase 0 Deliverables

The table below is the **authoritative map of all 21 Phase 0 documents**. Use this as your navigation index.

### Project foundation

| Document | Purpose | Status |
|---|---|---|
| **[PROJECT_MASTER_BIBLE.md](PROJECT_MASTER_BIBLE.md)** ← *you are here* | Project objective, canon, principles, document map | Phase 0 |
| [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md) | All deferred decisions with options, leanings, and resolution criteria | Phase 0 |
| [LEGACY_REUSE_AUDIT.md](LEGACY_REUSE_AUDIT.md) | Classification of every legacy system (import / adapt / reconstruct / obsolete) | Phase 0 |
| [REFERENCE_GAME_STUDY.md](REFERENCE_GAME_STUDY.md) | Lessons from Power Play USA, Battle for the Hill, A House Divided, Suzerain, CK3 | Phase 0 |

### Game design

| Document | Purpose | Status |
|---|---|---|
| [MULTIPLAYER_GAME_DESIGN.md](MULTIPLAYER_GAME_DESIGN.md) | Core multiplayer gameplay: parties, elections, legislature, executive, inactivity | Phase 0 |
| [TURN_ENGINE_DESIGN.md](TURN_ENGINE_DESIGN.md) | Tick cadence, hybrid action model, action economy, NPC processing | Phase 0 |

### Visual design

| Document | Purpose | Status |
|---|---|---|
| [VISUAL_REFERENCE_STUDY.md](VISUAL_REFERENCE_STUDY.md) | IA and visual lessons from reference games and editorial media | Phase 0 |
| VISUAL_DESIGN_CONCEPTS.md | Three alternative visual directions (A/B/C) with mockups | Phase 0 |
| DESIGN_SYSTEM_SPEC.md | Design-system tokens and components | Phase 0 |
| UX_ARCHITECTURE.md | Navigation and interaction architecture | Phase 0 |
| SCREEN_INVENTORY.md | Screen catalog with phase mapping | Phase 0 |

### Technical architecture

| Document | Purpose | Status |
|---|---|---|
| [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) | Stack (Next.js 15, PostgreSQL, Drizzle, Zod), command model, SSE, caching | Phase 0 |
| [DATABASE_DESIGN.md](DATABASE_DESIGN.md) | PostgreSQL schema: accounts, politicians, parties, elections, votes, messages | Phase 0 |
| [TURN_ENGINE_DESIGN.md](TURN_ENGINE_DESIGN.md) | *(also listed above)* Server-side simulation worker design | Phase 0 |
| [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md) | Upload pipeline, encoding, moderation queue, NPC placeholders | Phase 0 |
| [SECURITY_AND_MODERATION.md](SECURITY_AND_MODERATION.md) | Auth, anti-cheat, duplicate-account detection, moderation pipeline | Phase 0 |

### Performance and hosting

| Document | Purpose | Status |
|---|---|---|
| [PERFORMANCE_AND_BANDWIDTH_SPEC.md](PERFORMANCE_AND_BANDWIDTH_SPEC.md) | Hard budget targets: JS < 200 KB, portrait < 40 KB, LCP < 2.5 s | Phase 0 |
| [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md) | Hosting options, cost estimates at 100 / 1K / 10K players | Phase 0 |

### Planning and QA

| Document | Purpose | Status |
|---|---|---|
| [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) | Phases 0–5+ as integrated vertical slices | Phase 0 |
| [TESTING_STRATEGY.md](TESTING_STRATEGY.md) | Vitest (rules), Playwright (UI), integration, determinism, NPC regression | Phase 0 |
| [VISUAL_QA_STRATEGY.md](VISUAL_QA_STRATEGY.md) | Mandatory screenshot QA at four breakpoints; visual completion gate | Phase 0 |
| [PERFORMANCE_QA_STRATEGY.md](PERFORMANCE_QA_STRATEGY.md) | Lighthouse + Playwright network; cold/warm/nav/portrait/map/idle measurement | Phase 0 |

### Review brief

| Document | Purpose |
|---|---|
| [PHASE0_REVIEW_BRIEF.md](PHASE0_REVIEW_BRIEF.md) | Short review brief for the human: what was produced, what must be decided before Phase 1 |

---

## 5. What Is Locked vs. Open

### Locked (do not revisit without explicit team decision)

- Stack choices: Next.js 15 App Router, TypeScript, PostgreSQL 16, Drizzle ORM, Zod, Vitest, Playwright.
- Architecture: server-authoritative command model, hybrid tick engine, SSE for live updates (unless load tests require WebSocket).
- Database: PostgreSQL + JSONB (not MongoDB).
- Image format: WebP at quality 75–80 (not JPEG/PNG/AVIF in Phase 0).
- Performance budgets from [PERFORMANCE_AND_BANDWIDTH_SPEC.md](PERFORMANCE_AND_BANDWIDTH_SPEC.md) — hard gates.
- NPC AI: no LLM during the daily tick.
- All Terena canon listed in §2 above.

### Open (tracked in OPEN_DESIGN_DECISIONS.md)

- Visual direction: Concept A (Contemporary Editorial), B (Immersive Institutional), or C (Modern Character-Centric). **Decision required before Phase 1 begins.**
- Hosting vendor: Railway vs Render vs Fly.io vs Vercel + Railway split.
- Object storage / CDN: Cloudflare R2 vs AWS S3 + CloudFront vs Bunny.net.
- Queue backend: Postgres `sim_commands` table vs Redis Streams.
- Email provider: Resend vs Postmark vs AWS SES.
- Tick cadence: once-daily default, but may change after first playtest.
- In-game to real-time mapping: working assumption 1 real month = 1 in-game year.
- Action economy numbers: 2–5 actions/tick depending on office.
- Election window length: 5–7 real days.
- Launch feature cut: exactly which screens and flows make Phase 1 scope.
- Repo visibility: private during development vs public from day one.
- License.

Full details, options, and resolution criteria for each open decision: [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md).

---

## 6. Relationship to the Legacy Repository

The original Lorsain single-player project (located at `C:\Users\zydlo\OneDrive\Desktop\lorsain_project_package\Lorsain project`) remains:

1. **The canonical source of world and Terena data.** The JSON files in `data/` are imported verbatim as seed content. They are not duplicated or maintained in this repo.
2. **The source of proven algorithms.** Election math (`packages/sim/src/elections/`), the NPC agent system (`agents/`), and the command pattern (`engine.ts`) are ported/adapted — not reimplemented from scratch.
3. **The reference for UX patterns proven in the single-player context.** Role-contextual navigation, the political inbox / attention drawer, the entity inspector, and the dossier pattern are all validated designs that must be rebuilt (not ported) in the online shell. See [LEGACY_REUSE_AUDIT.md §Frontend Audit](LEGACY_REUSE_AUDIT.md).
4. **A museum, not an active dependency.** The legacy frontend, CSS archaeology (`legacy.css`), hash routing, `GameShell` monolith, and Dexie persistence are explicitly not ported. They remain in the legacy repo only.

**This repo starts with zero application code.** Phase 0 is planning only. Phase 1 begins once the visual direction decision is made.

---

## 7. Project Status at End of Phase 0

| Component | Status |
|---|---|
| World and Terena canon data | Located in legacy repo; import plan documented |
| Phase 0 planning docs (21 files) | Complete in `docs/` |
| Visual direction prototypes | In `prototypes/` — three interactive HTML concepts |
| Application code | **None yet** |
| Database schema | Designed in `docs/DATABASE_DESIGN.md`; not yet implemented |
| Infrastructure | Not yet provisioned |

**Next gate:** Visual direction approval → Phase 1 playable foundation begins.

---

*See also: [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) · [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md) · [PHASE0_REVIEW_BRIEF.md](PHASE0_REVIEW_BRIEF.md)*
