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

**Status**: ~~Open~~ → ✅ **RESOLVED — APPROVED FOR PRODUCTION**  
**Owner**: Human stakeholder  
**Resolved**: **2026-12-11** — Concept D *Contemporary Political Strategy*  
**Composition guidance**: ~60% Concept A editorial identity · ~25% Concept B institutional composition · ~15% Concept C character-centric interaction principles. Percentages are conceptual, not rigid.  
**Rationale**: Independent review rendered all seven Concept D screens at four breakpoints (28 renders); all passed document-width checks. Stakeholder approved Concept D as the authoritative visual foundation. Do not develop alternative visual concepts.  
**Production notes**: Use Concept D as a visual specification, not production code to copy. Establish one maintainable design system. Required corrections (mobile nav <390px, canon geography, dynamic dates, imperfect info, default portraits, font subsetting, privacy controls) are tracked in `docs/PHASE1_DEVELOPMENT_LOG.md`.

**Reference**: `prototypes/concept-d/` · `prototypes/index.html` · [VISUAL_DESIGN_CONCEPTS.md](VISUAL_DESIGN_CONCEPTS.md) · DESIGN_SYSTEM_SPEC.md

---

### OD-VA2: NPC Portrait Art Style

**Status**: ~~Open~~ → ✅ **RESOLVED**  
**Owner**: Human stakeholder + engineering  
**Resolved**: **2026-12-11** — Lightweight party-colored CSS/SVG **default portraits** for all NPCs (no individual image downloads). Terminology: "default portrait" (not "generated NPC portrait"). Human players use the full upload → crop → WebP → moderation pipeline per [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md).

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
| President | 5 |
| Out-of-office | 2 |

**Options for each number**: ±1 from the working assumption. The relative ordering (President > minister > frontbench > backbench > out-of-office) is probably correct; the absolute numbers need playtesting.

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

**Status**: ✅ **RESOLVED** — 2026-12-11  
**Chosen**: **Phase 1 + Phase 2 MVP** (accounts, characters, portraits, home/shell, parties, messaging, elections/campaigning foundation, NPC coexistence — polished vertical slices through political community + elections). Legislature/government remain later phases per roadmap unless explicitly expanded.  
**Owner**: Human stakeholder

---

### OD-B02: Repository Visibility

**Status**: ✅ **RESOLVED** — 2026-12-11  
**Chosen**: **Private during development**  
**Owner**: Human stakeholder

---

### OD-B03: License

**Status**: ✅ **RESOLVED** — 2026-12-11  
**Chosen**: **Proprietary / All Rights Reserved** for application code and project materials in this repository.  
**Owner**: Human stakeholder  
**Note**: Third-party reference game assets are not present and must not be included. Worldbuilding reuse from the original Lorsain project remains governed by that project's terms until explicitly relicensed.

---

### OD-B04: Monetisation Model

**Status**: Open — intentionally deferred beyond Phase 5  
**Owner**: Human stakeholder  
**Notes**: The five foundational principles (see [PROJECT_MASTER_BIBLE.md §3](PROJECT_MASTER_BIBLE.md)) explicitly prohibit pay-to-win mechanics and premium boosts. Acceptable monetisation options (cosmetics, supporter tier, one-time purchase) are compatible with the principles. The model must be decided before open beta but does not block development through Phase 5.

---

## Resolved Decisions

| ID | Decision | Chosen | Date |
|---|---|---|---|
| OD-VA1 | Visual direction | Concept D Contemporary Political Strategy — APPROVED for production | 2026-12-11 |
| OD-VA2 | NPC portrait art | Default party-colored CSS/SVG placeholders (no per-NPC downloads) | 2026-12-11 |
| OD-B01 | Launch feature cut | Phase 1 + Phase 2 MVP | 2026-12-11 |
| OD-B02 | Repository visibility | Private during development | 2026-12-11 |
| OD-B03 | License | Proprietary | 2026-12-11 |
| — | Database engine | PostgreSQL 16 + Drizzle | Phase 0 planning |
| — | Image format for portraits | WebP | Phase 0 planning |
| — | Server-side image library | Sharp (Node.js / libvips) | Phase 0 planning |
| — | Validation library | Zod | Phase 0 planning |
| — | Test runner | Vitest + Playwright | Phase 0 planning |
| — | Frontend framework | Next.js 15 App Router + React 19 + TypeScript | Phase 0 planning |
| — | No LLM during daily tick | Confirmed: all NPC simulation is deterministic arithmetic | Phase 0 planning |
| — | Server-authoritative command model | Confirmed: all mutations via typed commands, server resolves | Phase 0 planning |
