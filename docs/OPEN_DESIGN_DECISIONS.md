# Open Design Decisions — Lorsain Online

> **Phase 0 Planning Document**  
> Status: Living document — decisions are resolved here and stricken when finalized  
> Related: All Phase 0 docs link here for unresolved vendor and design choices  
> See also: [PROJECT_MASTER_BIBLE.md §5](PROJECT_MASTER_BIBLE.md) · [PHASE0_REVIEW_BRIEF.md](PHASE0_REVIEW_BRIEF.md)

This document tracks decisions that are intentionally deferred — they depend on prototyping results, vendor pricing, or player feedback. Each item has a **decision owner**, a **target resolution date**, and the **information needed** to resolve it.

**How to use this document:**  
When a decision is resolved:
1. Update this entry with the chosen option and brief rationale.
2. Strikethrough the "open" status.
3. Update any docs that reference this decision to reflect the final choice.
4. Record the decision date.
5. Move the entry to the Resolved Decisions table at the bottom.

---

## Visual Design Decisions

### OD-VA1: Visual Direction

**Status**: 🔴 **OPEN — BLOCKING Phase 1**  
**Owner**: Human stakeholder (requires human design decision)  
**Target resolution**: Before Phase 1 begins. **This is the most urgent decision.**  
**Options**:

| Option | Concept | Character | Best fit when |
|---|---|---|---|
| **Concept A** | Contemporary Editorial Politics | Clean editorial layouts; news-magazine typography; high-contrast clean UI | Priority is accessibility and broad appeal; inspired by The Guardian / election broadcast design |
| **Concept B** | Immersive Institutional Strategy | Dark atmospheric UI; institutional gravitas; parchment and brass materials; CK3-adjacent aesthetic | Priority is immersion and world atmosphere; appeals to strategy/grand-strategy players |
| **Concept C** | Modern Character-Centric Political Sim | Character-first layouts; portrait-driven cards; Suzerain-adjacent; warm palette | Priority is relationship and drama storytelling; appeals to narrative/RPG players |

**What is the same across all three:** The underlying Terena world, all gameplay, all technical architecture, all screen inventory. Visual direction affects only colour tokens, typography, surface materials, and illustration style. No concept requires a different component structure.

**Information needed**: Review the interactive prototypes in `prototypes/index.html`. Select A, B, or C. A hybrid (e.g., "Concept A colour palette with Concept B typography") is acceptable as a decision — write it down explicitly.

**Resolution criterion**: Human stakeholder reviews all three prototypes and selects one (or specifies a hybrid). Design system tokens are updated to reflect the chosen direction before any Phase 1 screen is built.

**Reference**: `prototypes/index.html` · DESIGN_SYSTEM_SPEC.md · VISUAL_REFERENCE_STUDY.md

---

### OD-VA2: NPC Portrait Art Style

**Status**: Open  
**Owner**: Human stakeholder + art direction  
**Target resolution**: Before Phase 1 portrait pipeline implementation  
**Options**:
- **Editorial illustrated busts** — semi-realistic, consistent with a news-magazine visual language (Concept A direction)
- **Painterly character portraits** — more stylised, atmospheric (Concept B direction)
- **Contemporary illustrated portraits** — flat-ish, character-forward (Concept C direction)
- **Procedural CSS/SVG placeholders only** — ship with purely CSS-generated avatars for all NPCs; replace with real art in a later update

**Lean toward**: Procedural CSS/SVG placeholders for Phase 1 (zero image requests, any art style can be dropped in later without architecture changes). The `PortraitSpec` schema from [LEGACY_REUSE_AUDIT.md §15](LEGACY_REUSE_AUDIT.md) defines the slot; the renderer is replaceable.

**Information needed**: Decision on whether Phase 1 ships with real illustrated NPC art or CSS/SVG placeholders. If real art: art direction, artist brief, timeline, budget.

**Reference**: [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md) · [PERFORMANCE_AND_BANDWIDTH_SPEC.md §4.4](PERFORMANCE_AND_BANDWIDTH_SPEC.md)

---

## Infrastructure Decisions

### OD-001: Hosting Platform

**Status**: Open  
**Owner**: Engineering lead  
**Target resolution**: Before first deployment  
**Options**:
- **Railway** — best DX, integrated Postgres, predictable pricing, easy worker support
- **Render** — similar DX to Railway; slightly more manual Postgres config
- **Fly.io** — more control over infrastructure, Anycast routing, higher ops complexity
- **Vercel (web) + Railway (worker + DB)** — optimal Next.js DX but split platform

**Lean toward**: Railway for Phase 1 (best DX for a small team, integrated Postgres, worker support). Migrate to Fly.io if operational control becomes necessary at scale.

**Information needed**: Prototype deployment to Railway and Fly.io; compare actual pricing at 500-player load estimate.

**Resolution criterion**: Deploy a staging environment to the chosen platform. If costs are within model from [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md), lock it.

**Reference**: [HOSTING_AND_COST_MODEL.md §2.1](HOSTING_AND_COST_MODEL.md)

---

### OD-002: Object Storage and CDN Provider

**Status**: Open  
**Owner**: Engineering lead  
**Target resolution**: Before first portrait upload feature  
**Options**:
- **Cloudflare R2 + CDN** — zero egress fees, strong default choice; requires Cloudflare account
- **AWS S3 + CloudFront** — mature, more tooling, higher egress cost (~$0.085/GB)
- **Bunny.net** — cheap egress (~$0.01/GB), simpler than AWS, less market presence

**Lean toward**: Cloudflare R2 (zero egress, no extra CDN subscription needed).  
**Blocker**: Confirm R2 supports presigned URLs / server-side upload pattern used by portrait pipeline.

**Reference**: [PORTRAIT_SYSTEM_DESIGN.md §2.5](PORTRAIT_SYSTEM_DESIGN.md) · [HOSTING_AND_COST_MODEL.md §2.4](HOSTING_AND_COST_MODEL.md)

---

### OD-003: Queue Backend (Redis vs Postgres)

**Status**: Open  
**Owner**: Engineering lead  
**Target resolution**: Before sim worker implementation  
**Options**:
- **Postgres `sim_commands` table** — zero extra infra; sufficient for < 1000 commands/min; simpler ops
- **Redis Streams** — lower latency; needed if tick volume overwhelms Postgres LISTEN/NOTIFY

**Lean toward**: Start with Postgres; migrate to Redis if p95 tick latency > 500 ms in load testing.

**Reference**: [TECHNICAL_ARCHITECTURE.md §1.6](TECHNICAL_ARCHITECTURE.md)

---

### OD-004: Email Provider

**Status**: Open  
**Owner**: Engineering lead  
**Target resolution**: Before email verification feature  
**Options**:
- **Resend** — excellent DX, React Email integration, free tier 3K/mo
- **Postmark** — strong deliverability reputation, $15/mo base
- **AWS SES** — cheapest at scale ($0.10/1K), highest setup complexity

**Lean toward**: Resend for Phase 0–1 (DX and free tier); evaluate SES at > 50K sends/mo.

---

## Real-Time Architecture Decisions

### OD-005: SSE vs WebSocket

**Status**: Open — pending load test  
**Owner**: Engineering lead  
**Target resolution**: After SSE prototype and load test  
**Options**:
- **SSE (Server-Sent Events)** — simpler, works over HTTP/2 multiplexing, no sticky session requirement, unidirectional (server → client)
- **WebSocket** — full-duplex, needed if client needs to push high-frequency events; more complex proxy config

**Lean toward**: SSE. Revisit only if a game feature requires client-to-server push at > 1 event/second (current game design does not require this).

**Reference**: [TECHNICAL_ARCHITECTURE.md §3](TECHNICAL_ARCHITECTURE.md)

---

## Game Design Decisions

### OD-010: Tick Cadence

**Status**: Open  
**Owner**: Game designer / engineering lead  
**Target resolution**: After Phase 1 first playtest cycle  
**Working default**: 1 tick per real day, 00:00 UTC  
**Options**:

| Cadence | 4-yr Assembly term | Pros | Cons |
|---|---|---|---|
| Once per real day | ~208 days (~7 months) | Simple; cheap; rolling 24h window is fair | Coalition negotiations may feel slow |
| Twice per real day | ~104 days (~3.5 months) | Faster feedback | Splits the natural daily window |
| Variable: slow during legislature, fast during elections | Depends on configuration | Best gameplay feel | More complex; harder to communicate to players |

**Lean toward**: Once per real day as a starting point. During election campaign windows, increase to twice-daily to give the campaign period more urgency.

**Resolution criterion**: After at least one complete in-game election cycle in a playtest, ask: "Did the campaign period feel appropriately frenetic? Did the legislative session feel appropriately stable?" Adjust cadence accordingly.

**Reference**: [TURN_ENGINE_DESIGN.md §5.1](TURN_ENGINE_DESIGN.md)

---

### OD-011: In-Game to Real-Time Mapping

**Status**: Open  
**Owner**: Game designer  
**Target resolution**: Phase 1 prototype playtest  
**Working assumption**: 1 real month = 1 in-game year (4-year Assembly term = 4 real months)  
**Options**:

| Mapping | 4-yr Assembly term (real) | Comment |
|---|---|---|
| 1 real week = 1 in-game year | 4 weeks | Very fast; election every month |
| **1 real month = 1 in-game year** *(working default)* | 4 months | Moderate; 3 elections per real year |
| 1 real month = 6 in-game months | 8 months | Slower; ~1.5 elections per real year |
| 1 real year = 1 in-game year | 4 real years | Real-time; too slow |

**Information needed**: How many elections should a player experience in their first year of playing? The answer to this question determines the right mapping.

**Resolution criterion**: Playtest feedback from Phase 1. If players feel they "never get to do anything before an election arrives," slow down. If they feel "this term is dragging," speed up.

**Reference**: [TURN_ENGINE_DESIGN.md §5.2](TURN_ENGINE_DESIGN.md)

---

### OD-012: Action Economy Numbers

**Status**: Open  
**Owner**: Game designer  
**Target resolution**: Phase 2 playtesting  
**Working assumption** (from [TURN_ENGINE_DESIGN.md §6.2](TURN_ENGINE_DESIGN.md)):

| Player status | Base actions/tick |
|---|---|
| Backbench MP | 3 |
| Opposition frontbench / spokesperson | 4 |
| Cabinet minister | 4 |
| Prime Minister / President | 5 |
| Out-of-office | 2 |

**Options for each number**: ±1 from the working assumption. The relative ordering (PM > minister > frontbench > backbench > out-of-office) is probably correct; the absolute numbers need playtesting.

**Open sub-questions:**
- Do unused actions bank? (Working assumption: no. Prevents "action dump" but punishes irregular play patterns.)
- Do actions have varying costs? (A national rally = 2 points; a local canvass = 1 point.)
- Does office level grant access to different action *types* or more action *points*? (Current design: both — but types matter more than count.)

**Resolution criterion**: After Phase 2 playtest: do players feel action-starved (increase) or unconstrained (decrease)?

**Reference**: [TURN_ENGINE_DESIGN.md §5.3](TURN_ENGINE_DESIGN.md) · [MULTIPLAYER_GAME_DESIGN.md §3.2](MULTIPLAYER_GAME_DESIGN.md)

---

### OD-013: Election Window Length

**Status**: Open  
**Owner**: Game designer  
**Target resolution**: Phase 2 playtesting  
**Working assumption**: 5–7 real days campaign window; one tick per day during campaign  
**Options**: 3 days (intense), 5 days (default), 7 days (leisurely), 10 days (slow burn)  
**Resolution criterion**: Player feedback on whether the campaign period felt meaningful and accessible to players with limited daily availability.

**Reference**: [TURN_ENGINE_DESIGN.md §5.4](TURN_ENGINE_DESIGN.md)

---

### OD-014: Out-of-Office Play Loop (depth)

**Status**: Open  
**Owner**: Game designer  
**Target resolution**: Phase 2 design sprint  
**Question**: How much content should be available to a politician who has no Assembly seat and holds no executive office?  
**Options**:
- **Minimal viable (Phase 1):** Party membership actions, public statements, internal party lobbying, faction membership. Effectively a "waiting room" with light content.
- **Meaningful (Phase 2):** Add party spokesperson roles with substantive actions, constituency organising, committee advisor roles, campaign manager for other candidates.
- **Rich (Phase 3+):** Civil society connections, media relationship-building, think-tank fellowship, regional council roles (if local government layer is added).

**Lean toward**: Minimal viable for Phase 1; meaningful for Phase 2. The "careers survive defeat" principle (Principle 3) only holds if out-of-office has real content.

**Reference**: [MULTIPLAYER_GAME_DESIGN.md §7.4](MULTIPLAYER_GAME_DESIGN.md) · [PROJECT_MASTER_BIBLE.md §3](PROJECT_MASTER_BIBLE.md)

---

## Frontend / UI Decisions

### OD-006: Portrait Crop UI Library

**Status**: Open  
**Owner**: Frontend lead  
**Target resolution**: Before portrait upload UI implementation  
**Options**:
- **`react-image-crop`** — 10 KB, well-maintained, no canvas fingerprint issues
- **`cropperjs`** — more features, larger bundle (~25 KB)
- **Custom canvas implementation** — maximum control, development cost

**Lean toward**: `react-image-crop` — fits bundle budget, sufficient feature set.

**Reference**: [PORTRAIT_SYSTEM_DESIGN.md §2.3](PORTRAIT_SYSTEM_DESIGN.md)

---

### OD-007: Map Rendering Library

**Status**: Open  
**Owner**: Frontend lead  
**Target resolution**: Before map view implementation  
**Options**:
- **MapLibre GL JS** — open source, WebGL, strong performance, ~200 KB (heavy — load dynamically)
- **Leaflet** — lighter (~40 KB), raster tiles, less smooth at district-level
- **Custom SVG/Canvas** — full control, significant dev effort; viable if district count < 500

**Lean toward**: Custom SVG for Phase 1 (simpler, no WebGL dependency; Terena has 48 constituencies which is very manageable as SVG). Re-evaluate if 3D or tile-based provincial map is needed in Phase 5+.

**Reference**: [PERFORMANCE_AND_BANDWIDTH_SPEC.md §6](PERFORMANCE_AND_BANDWIDTH_SPEC.md)

---

## Moderation and Trust Decisions

### OD-008: Portrait Auto-Approve Threshold

**Status**: Open  
**Owner**: Moderation lead  
**Target resolution**: After first 100 portrait submissions  
**Options**:
- Never auto-approve (maximum safety, highest moderator load)
- Auto-approve after 10 consecutive approved portraits from same account
- Trust-score system based on account age + prior approvals

**Reference**: [PORTRAIT_SYSTEM_DESIGN.md §5.4](PORTRAIT_SYSTEM_DESIGN.md)

---

### OD-009: Perceptual Similarity Check for Portraits

**Status**: Open  
**Owner**: Engineering / Moderation  
**Target resolution**: Phase 0.5  
**Question**: Should we flag near-duplicate portrait uploads (same photo cropped differently, or minor edits to a rejected image)?  
**Options**:
- pHash comparison against all prior uploads by same account
- pHash against all active portraits (broader but more false positives)
- Skip in Phase 0 (manual review catches re-uploads)

**Reference**: [PORTRAIT_SYSTEM_DESIGN.md §5.4](PORTRAIT_SYSTEM_DESIGN.md)

---

## Authentication Decisions

### OD-010: OAuth / Social Login

**Status**: Deferred to Phase 2  
**Owner**: Engineering lead  
**Notes**: Not in Phase 1. Requires `oauth_identities` table and provider registration. The session architecture supports adding OAuth providers without breaking existing password-based sessions. Provider list (Google, GitHub, Apple, Discord) to be confirmed.

**Reference**: [SECURITY_AND_MODERATION.md §1.5](SECURITY_AND_MODERATION.md)

---

## Project and Business Decisions

### OD-B01: Launch Feature Cut

**Status**: Open  
**Owner**: Human stakeholder  
**Target resolution**: End of Phase 2 (before Phase 3 begins)  
**Question**: What is the minimum feature set for a "Phase 1 launch" (closed alpha)? The [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) describes phases but the exact cut-line is a business decision.  
**Options**:
- **Conservative (Phase 1 only):** Account creation, character creation, portrait upload, NPC-dominant world, one election cycle, messaging, statements. No campaign actions or legislature.
- **Standard (Phase 1 + Phase 2 MVP):** Everything above + campaign actions, STV election with human candidates, Assembly voting.
- **Full (Phase 1–3 MVP):** Everything above + government formation, cabinet, coalition negotiation.

**Lean toward**: Standard (Phase 1 + Phase 2 MVP). A political simulation without elections isn't compelling to invite testers to.

**Resolution criterion**: Human stakeholder sets the launch scope before Phase 3 development begins.

---

### OD-B02: Repository Visibility

**Status**: Open  
**Owner**: Human stakeholder  
**Target resolution**: Before first public mention of the project  
**Options**:
- **Private during development; public at launch** — standard indie game practice; prevents forks before the game has an identity
- **Public from day one** — builds in public; community can follow along; risk of early fork
- **Source-available (public source, restricted license)** — readable but not forkable; requires explicit license choice

**Lean toward**: Private during development through Phase 4 (closed beta). Make public at or after open beta.

**Resolution criterion**: Human stakeholder decision. No technical dependency — the repo structure is the same either way.

---

### OD-B03: License

**Status**: Open  
**Owner**: Human stakeholder  
**Target resolution**: Before public repository or public release  
**Options**:
- **Proprietary / All Rights Reserved** — maximum control; standard for a commercial game
- **AGPL-3.0** — copyleft; anyone who runs a modified version must open-source it; protects against silent forks
- **MIT** — permissive; anyone can fork freely; not typical for a commercial game
- **Custom source-available license** (e.g., Business Source License 1.1) — public source, commercial use restricted for N years then converts to open source

**Lean toward**: Proprietary for the application code (standard commercial game practice). Creative Commons for the worldbuilding content (Terena canon, Lorsain world data) could be considered separately.

**Resolution criterion**: Human stakeholder decision; consult a lawyer before committing to any copyleft option.

**Note**: Third-party reference game assets are not present in this repository and must not be included regardless of license choice.

---

### OD-B04: Monetisation Model

**Status**: Open — intentionally deferred beyond Phase 5  
**Owner**: Human stakeholder  
**Notes**: The five foundational principles (see [PROJECT_MASTER_BIBLE.md §3](PROJECT_MASTER_BIBLE.md)) explicitly prohibit pay-to-win mechanics and premium boosts. Acceptable monetisation options (cosmetics, supporter tier, one-time purchase) are compatible with the principles. The model must be decided before open beta but does not block development through Phase 5.

---

## Resolved Decisions

| ID | Decision | Chosen | Date |
|---|---|---|---|
| — | Database engine | PostgreSQL 16 + Drizzle | Phase 0 planning |
| — | Image format for portraits | WebP | Phase 0 planning |
| — | Server-side image library | Sharp (Node.js / libvips) | Phase 0 planning |
| — | Validation library | Zod | Phase 0 planning |
| — | Test runner | Vitest + Playwright | Phase 0 planning |
| — | Frontend framework | Next.js 15 App Router + React 19 + TypeScript | Phase 0 planning |
| — | No LLM during daily tick | Confirmed: all NPC simulation is deterministic arithmetic | Phase 0 planning |
| — | Server-authoritative command model | Confirmed: all mutations via typed commands, server resolves | Phase 0 planning |
