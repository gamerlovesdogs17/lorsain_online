# Phase 0 Review Brief

**Local path:** `C:\Users\zydlo\OneDrive\Desktop\lorsain_online`  
**GitHub remote:** pending `gh auth login` — see [`GITHUB_SETUP.md`](../GITHUB_SETUP.md)  
**Prototypes:** open [`prototypes/index.html`](../prototypes/index.html) in a browser  


> **For the human stakeholder**  
> Purpose: Tell you what was produced, what it means, and what you must decide before Phase 1 can begin.  
> Date: December 2026

---

## What Was Produced

Phase 0 has produced **21 planning documents** in `docs/` covering every dimension of the project — world canon, game design, technical architecture, visual design, testing, performance, and hosting. No application code has been written yet. This was intentional: plan carefully before building.

### The 21 documents at a glance

**Foundation**
- [PROJECT_MASTER_BIBLE.md](PROJECT_MASTER_BIBLE.md) — What the project is, what is locked, what is open, the document map.
- [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md) — Every unresolved choice with options, leanings, and resolution criteria.
- [LEGACY_REUSE_AUDIT.md](LEGACY_REUSE_AUDIT.md) — Classification of every system in the original Lorsain project.
- [REFERENCE_GAME_STUDY.md](REFERENCE_GAME_STUDY.md) — Lessons from Power Play USA, Battle for the Hill, A House Divided, Suzerain, CK3.

**Game design**
- [MULTIPLAYER_GAME_DESIGN.md](MULTIPLAYER_GAME_DESIGN.md) — The full game: parties, elections, legislature, executive, inactivity.
- [TURN_ENGINE_DESIGN.md](TURN_ENGINE_DESIGN.md) — How time works: hybrid continuous-action / scheduled-tick model.

**Visual design**
- [VISUAL_REFERENCE_STUDY.md](VISUAL_REFERENCE_STUDY.md) — Visual and IA lessons from political games and editorial media.
- VISUAL_DESIGN_CONCEPTS.md — Three interactive visual prototypes (open `prototypes/index.html`).
- DESIGN_SYSTEM_SPEC.md — Design system tokens and components.
- UX_ARCHITECTURE.md — Navigation and interaction architecture.
- SCREEN_INVENTORY.md — Every screen, with phase mapping.

**Technical architecture**
- [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) — Stack, command model, SSE, caching, scalability.
- [DATABASE_DESIGN.md](DATABASE_DESIGN.md) — PostgreSQL schema.
- [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md) — Photo upload, encoding, moderation, NPC placeholders.
- [SECURITY_AND_MODERATION.md](SECURITY_AND_MODERATION.md) — Auth, anti-cheat, moderation pipeline.

**Performance and hosting**
- [PERFORMANCE_AND_BANDWIDTH_SPEC.md](PERFORMANCE_AND_BANDWIDTH_SPEC.md) — Hard budget targets.
- [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md) — Cost estimates at different player tiers.

**Planning and QA**
- [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) — Six phases from foundation to beta, each as a vertical slice.
- [TESTING_STRATEGY.md](TESTING_STRATEGY.md) — Vitest, Playwright, integration tests, determinism, NPC regression.
- [VISUAL_QA_STRATEGY.md](VISUAL_QA_STRATEGY.md) — Screenshot QA at four breakpoints; visual completion gate.
- [PERFORMANCE_QA_STRATEGY.md](PERFORMANCE_QA_STRATEGY.md) — Lighthouse CI, Playwright network profiling, load tests.

---

## Key Recommendations

The following are the most important design and architecture recommendations emerging from Phase 0 planning:

### 1. Hybrid tick engine is the right model

The recommended approach — player actions submitted any time, resolved at a daily simulation tick — is the correct architecture for a persistent multiplayer political sim. It:
- Is fair across time zones (rolling 24-hour submission window).
- Is accessible to students and working adults (playable in 15–30 min/day).
- Is cost-effective (heavy simulation is a single daily batch job).
- Has precedent in successful browser-based strategy games.

The exact tick cadence (once daily vs. twice daily) and the in-game-to-real-time mapping need playtesting to finalise — but the fundamental architecture is sound.

### 2. Build the monorepo structure before writing any screen

The package structure (`packages/types`, `packages/sim-core`, `packages/db`, `apps/web`, `apps/sim-worker`) must be established before any application code. Getting this wrong is expensive to fix later. The separation of pure simulation logic (`sim-core`) from infrastructure (`db`, `web`, `sim-worker`) is essential for testability and long-term maintainability.

### 3. Port the legacy election math before building anything election-related

The election algorithms in the original Lorsain project (`packages/sim/src/elections/`) are correct, well-tested, and hard to replicate from scratch. Port them into `packages/sim-core` as the first substantive code task. The hardening tests travel with them. This is a week of focused work that saves months of future debugging.

### 4. Performance budgets are hard gates, not aspirations

The JS < 200 KB and LCP < 2.5 s targets are pass/fail in CI from day one. It is far easier to stay within budget incrementally than to cut a bloated bundle at launch. Install size-limit and Lighthouse CI before merging the first screen component.

### 5. Visual direction must be chosen before Phase 1 begins

The design system tokens — colour palette, typography, surface materials — need to be decided before building UI components. Building with placeholder tokens and "updating later" creates rework. The interactive prototypes in `prototypes/index.html` are designed to make this decision easy: open them, compare the three concepts, pick one.

### 6. NPC CSS/SVG placeholders for Phase 1 portraits

Do not block Phase 1 on commissioned portrait art for NPC politicians. Ship Phase 1 with CSS/SVG-generated placeholders. The `PortraitSpec` schema is already designed to allow the renderer to be swapped out without touching the architecture. Art can be added in Phase 2 or later when the visual direction is confirmed and the game is worth investing art budget in.

---

## What You Must Decide Before Phase 1

The following decisions are **blocking**. Phase 1 cannot begin until they are made.

### Decision 1: Visual Direction (OD-VA1) — 🔴 MOST URGENT

Open `prototypes/index.html` in a browser. Compare Concepts A, B, and C across the five screens shown. Choose one (or specify a named hybrid, e.g., "Concept A layout with Concept B colour palette").

**This is a human judgment call.** No amount of additional analysis will resolve it. The technical team needs an answer to begin building.

> **Answer format:** "Visual direction: [A / B / C / A with B palette / other]"

---

### Decision 2: Launch Feature Cut (OD-B01)

What is the minimum feature set for the first invited group of testers? The [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) defines phases. The question is: how far through Phase 2 must you be before you can invite the first alpha testers?

**Recommendation:** Phase 1 + Phase 2 MVP (campaign actions + one human election cycle). A political sim without an election to participate in is not compelling enough to invite testers to.

> **Answer format:** "Launch cut: [Phase 1 only / Phase 1 + Phase 2 MVP / Phase 1–3 MVP]"

---

### Decision 3: Repository Visibility (OD-B02)

Is this repository private during development, or public from day one?

**Recommendation:** Private through Phase 4 closed beta. This is standard practice and costs nothing to change later.

> **Answer format:** "Repository: [private during dev / public from day one / source-available]"

---

### Decision 4: License (OD-B03)

What is the license for the application code? This needs to be decided before the repository is made public or any contributor is invited.

**Recommendation:** Proprietary (all rights reserved) for the application code. This is the standard commercial game default and the safest choice if you haven't thought deeply about open source strategy.

> **Answer format:** "License: [proprietary / AGPL / MIT / BSL / other]"

---

## Decisions That Can Wait Until Phase 2

The following are OPEN but not blocking Phase 1. They should be resolved before Phase 2 begins.

| Decision | Ref | Why it can wait |
|---|---|---|
| Hosting vendor (Railway vs Render vs Fly.io) | OD-001 | Phase 1 can run locally; deploy to staging once you need external testers |
| Object storage / CDN (R2 vs S3 vs Bunny) | OD-002 | Portrait upload pipeline is Phase 1 but CDN can be configured after scaffolding |
| Tick cadence (once-daily vs twice-daily) | OD-010 | Working default (once-daily) is fine for Phase 1; tune after playtesting |
| In-game time mapping | OD-011 | Working default (1 real month = 1 in-game year) is fine for Phase 1 |
| Action economy numbers | OD-012 | Working defaults (3–5 per tick) are fine for Phase 2 start; tune after playtesting |
| NPC portrait art style | OD-VA2 | CSS/SVG placeholders ship in Phase 1; art decision needed before Phase 2 |
| Email provider (Resend vs Postmark vs SES) | OD-004 | Email verification needed in Phase 1; Resend free tier covers Phase 1 volume easily |

---

## Reading Order for a Quick Review

If you want to understand the project without reading all 21 documents, read these four in order:

1. [PROJECT_MASTER_BIBLE.md](PROJECT_MASTER_BIBLE.md) — 10 minutes. Understand the objective, canon, and principles.
2. [MULTIPLAYER_GAME_DESIGN.md](MULTIPLAYER_GAME_DESIGN.md) — 20 minutes. Understand the game.
3. [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) — 10 minutes. Understand the plan.
4. [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md) — 15 minutes. Understand what is still open.

Then open `prototypes/index.html` and make the visual direction decision.

---

## Confidence Assessment

| Dimension | Confidence | Notes |
|---|---|---|
| Technical architecture | ✅ High | Stack, schema, command model, and tick engine are well-specified. No major unknowns. |
| Game design (core loop) | ✅ High | Fundamentals are solid. Action economy and time mapping need playtesting. |
| Election math | ✅ High | Legacy algorithms are proven and testable. Port, don't rewrite. |
| Visual design | ⚠️ Pending decision | Three strong concepts; decision needed from stakeholder. |
| NPC simulation depth | ⚠️ Medium | Framework is correct; depth of NPC personality modelling will need iteration. |
| Moderation at scale | ⚠️ Medium | Architecture is correct; real moderation load is unknown until beta. |
| Hosting costs | ✅ Reasonable estimate | Cost model is reasonable; actual costs need a real staging deployment to verify. |
| Timeline | ⚠️ Not estimated | No timeline has been produced in Phase 0. Phase 1 duration depends on team size and availability. |

---

*This brief was produced as part of Phase 0 planning. All referenced documents are in `docs/`.*
