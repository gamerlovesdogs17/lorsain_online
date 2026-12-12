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

**Status**: ~~Open~~ → ⚠️ **PROVISIONAL — Render sole paid provider**  
**Owner**: Engineering lead + stakeholder  
**Resolved (provisional)**: **2026-12-12** — **Render** as preferred sole paid infrastructure for invite-only small-community deploy. Hard ceiling **$25/month**. Target ~$20.55 (Starter web + Starter worker + Basic PG + small disks). **Do not purchase yet.**  
**Scale**: 20–30 regular humans; 10–15 simultaneous; one world; ~530 NPCs.  
**Reference**: [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md)

### OD-001b: Always-on Worker vs Render Cron

**Status**: ~~Open~~ → ✅ **RESOLVED FOR LAUNCH — always-on Starter worker; Cron deferred**  
**Owner**: Engineering lead + stakeholder  
**Resolved**: **2026-12-12 (Phase 5A)** — **Launch with always-on Starter worker** (`lorsain-worker`, `0.5c-512mb`, ~$7 → stack **~$20.55/mo**). Blueprint: [`render.yaml`](../render.yaml). Worker poll **15 s** (`WORKER_POLL_INTERVAL_MS=15000`).  
**Rationale**: Phase 3/5A benches fit the 512 MB / 0.5 CPU envelope; institutional vote/election/NPC executive drain needs reliable timely wakeups. Cron is **feasible** (Postgres claim/lease is idempotent; ≤15–30 min cadence + daily tick) but **deferred** — cold-start and coarse cadence add risk for modest savings (~$13.55/mo without worker).  
**Not irreversible**: Revisit Cron-only after a production-hardened Cron entrypoint and stakeholder cost review.  
**Reference**: [HOSTING_AND_COST_MODEL.md §3](HOSTING_AND_COST_MODEL.md) · [FINAL_OPTIMIZATION_REPORT.md](FINAL_OPTIMIZATION_REPORT.md) · [RENDER_DEPLOYMENT.md](RENDER_DEPLOYMENT.md)

---

### OD-002: Object Storage and CDN Provider

**Status**: ~~Open~~ → ✅ **RESOLVED FOR LAUNCH — Render persistent disk (not R2)**  
**Owner**: Engineering lead + stakeholder  
**Resolved**: **2026-12-12 (Phase 5A)** — Human portraits on a **Render persistent disk** attached to `lorsain-web`: **1 GB**, mount **`/var/data/portraits`**, env **`PORTRAIT_STORAGE_ROOT=/var/data/portraits`** (absolute path). Cloudflare R2 / paid CDN **not required**. NPC portraits remain CSS defaults (0 image bytes).  
**Ops notes**: Disk-backed web = single instance + brief downtime on each deploy; daily disk snapshots (~7 days); size can grow but not shrink. Storage interface remains abstracted for a future adapter if needed.  
**Reference**: [`render.yaml`](../render.yaml) · [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md) · [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md) · [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md)

---

### OD-003: Queue Backend (Redis vs Postgres)

**Status**: ~~Open~~ → ✅ **PROVISIONAL** — Postgres `sim_commands`  
**Owner**: Engineering lead  
**Chosen**: **Postgres command table** for Phase 2. Redis deferred until technically necessary (latency / multi-instance rate limits).  
**Reference**: [TECHNICAL_ARCHITECTURE.md §1.6](TECHNICAL_ARCHITECTURE.md)

---

### OD-004: Email Provider / Invite-Only Auth

**Status**: ~~Open~~ → ⚠️ **PROVISIONAL — invite-only preferred for initial deploy**  
**Owner**: Engineering lead + stakeholder  
**Chosen (provisional)**: **2026-12-12** — **Invite-only registration** with hashed single-use invite tokens + password (argon2id); admin/stakeholder-issued recovery tokens. **Does not require external email** for initial invite-only mode. Preserve existing **console / Resend** transports as **optional** deployment modes without weakening session/password security.  
**Reference**: [HOSTING_AND_COST_MODEL.md §6](HOSTING_AND_COST_MODEL.md) · [PHASE1_COMPLETION_REPORT.md](PHASE1_COMPLETION_REPORT.md)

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

**Status**: ~~Open~~ → ✅ **PROVISIONAL PLAYTEST DEFAULT** (2026-12-11)  
**Owner**: Game designer / engineering lead  
**Chosen (provisional)**: **1 scheduled simulation tick per real day** (00:00 UTC). Development supports accelerated intervals and manually triggered ticks (`MANUAL_TICK=1` / `manual_tick` commands).  
**Centralized in**: [`packages/content/src/world-config.ts`](../packages/content/src/world-config.ts)  
**Not irreversible** — revisit after first complete election playtest.  
**Reference**: [TURN_ENGINE_DESIGN.md §5.1](TURN_ENGINE_DESIGN.md) · [PHASE2_CHECKPOINT.md](PHASE2_CHECKPOINT.md)

---

### OD-011: In-Game to Real-Time Mapping

**Status**: ~~Open~~ → ✅ **PROVISIONAL PLAYTEST DEFAULT — UPDATED 2026-12-11** (canon correction applied)  
**Owner**: Game designer  
**Chosen (provisional)**: **1 real day (1 tick) = 1 in-game month**.

Time mapping under this default:

| Term | Duration (canon) | Ticks (1 month/tick) | Real days |
|---|---|---|---|
| Presidential term (ART_III) | **5 years** | **60 ticks** | **≈ 60 real days** |
| Assembly term | **4 years** | **48 ticks** | **≈ 48 real days** |

> **Correction notice (2026-12-11):** An earlier version of this entry recorded "4-year presidential term ≈ 48 real days." This was erroneous. The Terena constitution (ART_III) mandates a **5-year** presidential term. The 48-day figure applies to the **Assembly term**, not the presidential term. All documents and code updated via independent review pass. See [PHASE2_INDEPENDENT_REVIEW.md](PHASE2_INDEPENDENT_REVIEW.md) DEF-001, DEF-003 and [CANON_RECONCILIATION.md](CANON_RECONCILIATION.md) CR-001, CR-010.

**Fairness note**: Campaign/vote windows remain **real-time institutional deadlines**, not forced onto tick fire, so players in different timezones can participate. Default campaign window = **7 real days** (~12% of a 60-tick presidential term; ~15% of a 48-tick Assembly term); open vote windows = **36 real hours**.  
**Sequencing note**: Phase 2B corrects config and tests; Phase 2C delivers the full legislature; Phase 3 delivers presidential executive. No Phase 3 implementation has begun.  
**Centralized in**: `WORLD_CONFIG.simulation` + `WORLD_CONFIG.institutions`  
**Not irreversible** — if campaigns feel too short/long after playtest, retune months-per-tick or window lengths without rewriting feature code.  
**Reference**: [TURN_ENGINE_DESIGN.md §5.2](TURN_ENGINE_DESIGN.md) · [PHASE2_CHECKPOINT.md](PHASE2_CHECKPOINT.md) · [CANON_RECONCILIATION.md](CANON_RECONCILIATION.md)

---

### OD-012: Action Economy Numbers

**Status**: ~~Open~~ → ✅ **PROVISIONAL PLAYTEST DEFAULT** (2026-12-11)  
**Owner**: Game designer  
**Chosen (provisional)**: **5 standard political actions per tick** for active politicians (MVP flat grant). Unused actions do **not** bank. Office-scaled tables from TURN_ENGINE_DESIGN remain available for later tuning.  
**Centralized in**: `WORLD_CONFIG.actions` + `politician_action_allowances` table  
**Open sub-questions retained for playtest**: varying action costs; office-specific action *types* vs points.  
**Reference**: [TURN_ENGINE_DESIGN.md §5.3](TURN_ENGINE_DESIGN.md) · [PHASE2_CHECKPOINT.md](PHASE2_CHECKPOINT.md)

---

### OD-013: Election Window Length

**Status**: ~~Open~~ → ✅ **PROVISIONAL PLAYTEST DEFAULT** (2026-12-11)  
**Owner**: Game designer  
**Chosen (provisional)**: **7 real days** campaign window; **3 real days** filing; tick cadence stays daily (no automatic twice-daily during campaign unless playtest demands it). Open ballot/vote windows use **36 real hours** independent of tick.  
**Centralized in**: `WORLD_CONFIG.institutions`  
**Reference**: [TURN_ENGINE_DESIGN.md §5.4](TURN_ENGINE_DESIGN.md) · [PHASE2_CHECKPOINT.md](PHASE2_CHECKPOINT.md)

---

### OD-015: NPC population vs human inactivity

**Status**: ~~Open~~ → ✅ **RESOLVED** (2026-12-12)  
**Owner**: Human stakeholder + engineering  
**Chosen**: Soft target **~530** active figures (humans + active NPCs). Human create/reactivate **reserves** one eligible NPC (not delete). Permanent leave **retires** the human character and **restores** a reserve NPC who does **not** inherit identity or office. Logout / temporary inactivity does **not** change population and **must not** impersonate the human. Human-created politicians **never** become NPC-controlled (overrides prior NPC-shadow). Protected officeholders and pending duties are never auto-reserved. Selection is deterministic and avoids weakening small parties.  
**Centralized in**: `WORLD_CONFIG.population` · [NPC_POPULATION_MANAGEMENT.md](NPC_POPULATION_MANAGEMENT.md)  
**Not irreversible** — `softActiveTarget` and inactivity real-day windows are playtest-tunable.

**Reference**: [NPC_POPULATION_MANAGEMENT.md](NPC_POPULATION_MANAGEMENT.md) · [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) Phase 4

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

**Status**: ✅ **RESOLVED** — 2026-12-11 · ⚠️ **DISCREPANCY — STAKEHOLDER ACTION REQUIRED**  
**Chosen**: **Private during development**  
**Owner**: Human stakeholder

> **Action required (2026-12-11):** Independent review accessed the GitHub repository as **publicly visible**, which contradicts the stakeholder-approved private setting. No code changes have been made by the reviewer or the AI. The stakeholder must **verify and correct the GitHub repository visibility setting** if it has drifted from private to public. See [PHASE2_INDEPENDENT_REVIEW.md](PHASE2_INDEPENDENT_REVIEW.md) DEF-016. Do not change visibility without explicit stakeholder confirmation.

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
| OD-010 | Tick cadence | 1 tick / real day (provisional playtest) | 2026-12-11 |
| OD-011 | Time mapping | 1 real day = 1 in-game month; presidential 60 real days (5 yr); Assembly 48 real days (4 yr) — corrected 2026-12-11 | 2026-12-11 |
| OD-012 | Action economy | 5 actions/tick flat MVP; no banking (provisional) | 2026-12-11 |
| OD-013 | Election windows | 7-day campaign; 36h open votes (provisional) | 2026-12-11 |
| OD-015 | NPC population | Soft target 530; reserve/restore; humans never become NPCs | 2026-12-12 |
| OD-003 | Queue backend | Postgres `sim_commands` (Redis not required) | 2026-12-11 |
| OD-004 | Auth / email | Invite-only preferred; email transports optional | 2026-12-12 |
| OD-001 | Hosting | Render sole paid provider; $25/mo ceiling; do not purchase yet | 2026-12-12 |
| OD-001b | Worker vs Cron | Launch with always-on Starter worker (~$20.55); Cron deferred | 2026-12-12 |
| OD-002 | Portraits | Render persistent disk 1 GB @ `/var/data/portraits` (R2 not required) | 2026-12-12 |
| — | Database engine | PostgreSQL 16 + Drizzle | Phase 0 planning |
| — | Image format for portraits | WebP | Phase 0 planning |
| — | Server-side image library | Sharp (Node.js / libvips) | Phase 0 planning |
| — | Validation library | Zod | Phase 0 planning |
| — | Test runner | Vitest + Playwright | Phase 0 planning |
| — | Frontend framework | Next.js 15 App Router + React 19 + TypeScript | Phase 0 planning |
| — | No LLM during daily tick | Confirmed: all NPC simulation is deterministic arithmetic | Phase 0 planning |
| — | Server-authoritative command model | Confirmed: all mutations via typed commands, server resolves | Phase 0 planning |
