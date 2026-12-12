# Legacy Reuse Audit — Lorsain Online Phase 0

**Project:** Lorsain Online (multiplayer successor)  
**Source:** `C:\Users\zydlo\OneDrive\Desktop\lorsain_project_package\Lorsain project`  
**Purpose:** Classify every major legacy system into one of four reuse categories before online architecture design begins.  
**Related:** [REFERENCE_GAME_STUDY.md](./REFERENCE_GAME_STUDY.md) · [VISUAL_REFERENCE_STUDY.md](./VISUAL_REFERENCE_STUDY.md)

---

## Reuse Categories

| Label | Meaning |
|-------|---------|
| **1 — Directly reusable** | Can be imported into the online repo with minimal changes; API or data schema survives intact. |
| **2 — Reusable with multiplayer adaptation** | Correct model and content; architecture needs adjustment (server authority, session ownership, concurrency). |
| **3 — Conceptually useful, reconstruct** | The design is proven and worth carrying forward, but the implementation must be rebuilt for the new stack. |
| **4 — Obsolete** | Do not port; the concept, code, or data has been superseded or is incompatible with the online direction. |

---

## 1. World / Country Bibles

### `data/world_countries.json` — The Lorsain World
**Category: 1 — Directly reusable**

Describes the entire fictional Lorsain world: ~50+ named countries, power tiers, alignment blocs (Non-Aligned Forum, Concord, etc.), bilateral relations with Terena, population figures, and SVG map path IDs. This is pure reference data with no client-side coupling. Import verbatim into the online content package; no structural changes needed. The `world_country_id` ↔ `state_id` crosswalk to the procedural Azgaar source is preserved in `data/canonical_crosswalk.json`.

### `data/world_leaders.json`, `data/world_history_timeline.json`, `data/world_institutions.json`
**Category: 1 — Directly reusable**

Foreign leader roster, institution definitions, and world-history timeline. All are static seed data referenced by the foreign-affairs engine. Load as a content pack; no code changes required.

### `data/terena_*.json` — Republic of Terena Scenario
**Category: 1 — Directly reusable (data) / 2 — Adapt (linkage)**

The 20+ Terena JSON files form a complete, carefully balanced starting scenario:

| File | Contents | Reuse note |
|------|----------|------------|
| `terena_parties.json` | 7 parties (LAB, NU, CR, GRN, RL, PM, IND) with factions, colors, nomination rules, 420-seat distribution | Directly reusable |
| `terena_geography.json` | 20 provinces + Federal District, populations, SVG path IDs | Directly reusable |
| `terena_economy_2028.json` | National + 21-province economic indices, sector exposure, fiscal pressure | Directly reusable |
| `terena_starting_figures.json` | NPC seed roster (NPC001–NPC030+), biographical data | Directly reusable |
| `scenario_terena_2028.json` | Canonical scenario envelope: date, seat counts, presidential election schedule, starting pressures | Needs server-side session init wrapper |
| `terena_constitution.json` | Constitutional text, amendment thresholds, court composition rules | Directly reusable |
| `terena_voter_blocs_2028.json` | Voter bloc definitions, ideology positions, turnout modifiers | Directly reusable |
| `terena_electoral_counting.json` | RCV/D'Hondt counting parameters by election type | Directly reusable |
| `terena_election_assembly_2026.json` | Historical 2026 constituency results | Directly reusable (starting state) |
| `terena_offices.json` | Office definitions, role kinds, succession rules | Directly reusable |
| `terena_media.json` | Media outlets with partisan lean, reach, genre | Directly reusable |
| `terena_issues.json` | Policy issue tree with salience and cross-party positions | Directly reusable |
| `terena_nomination_rules.json` | Party nomination procedures (RCV, delegate, direct member) | Directly reusable |
| `terena_pollsters.json` | Pollster profiles with house effects | Directly reusable |
| `terena_presidential_eligibility.json` | Eligibility rules for presidential candidacy | Directly reusable |
| `terena_presidential_administrations.json` | Historical presidential administrations | Directly reusable |
| `terena_historical_candidates_2026.json` | 2026 candidate data for scenario seed | Directly reusable |
| `terena_organizations.json` | Interest organizations (unions, business groups, advocacy) | Directly reusable |
| `terena_cities.json` | Major city data for maps and media datelines | Directly reusable |
| `terena_history_timeline.json` | Canonical Terena political history timeline | Directly reusable |

**Note on `_seed_figures_30.json`:** The 30-politician seed used for quick-build scenarios is directly reusable as an NPC bootstrap; online sessions will supplement with player-created politicians.

---

## 2. Election Math

### `packages/sim/src/elections/`
**Category: 2 — Reusable with multiplayer adaptation**

The election subsystem is the most valuable and hardest-to-replicate part of the codebase. It includes:

- **`assembly.ts`** — National Assembly seat allocation (D'Hondt with constituency + national threshold logic)
- **`presidential.ts`** — Presidential election: field management, two-round resolution, eligibility gating
- **`field.ts`** — Candidate standing, filing/withdrawal, field finalization
- **`state.ts`** — Electoral runtime state: scheduler seeds, poll snapshots, environment patches
- **`assembly-national.ts`**, **`assembly-cycle.ts`** — Assembly election cycle management

This math is correct and well-tested (see `elections.hardening.test.ts`, `determinism.test.ts`). For the online version:

- **Keep:** RCV/D'Hondt algorithms, polling model, two-round presidential logic, electoral environment patching
- **Adapt:** Election resolution must become a server-authoritative scheduled job, not a client command. The `resolveAssemblyElection` / `resolvePresidentialElection` calls must run in a turn worker with full state authority, not inside a player action handler.
- **Adapt:** Candidate filing from multiple players requires a concurrent-safe filing queue; the single-writer assumption in `fileAssemblyCandidacy` must be replaced.

---

## 3. Sim Engine / Turns

### `packages/sim/src/engine.ts`
**Category: 2 — Reusable with multiplayer adaptation**

The engine (`engine.ts`, ~4000 lines after imports) is a command-sourced state machine. All mutations flow through typed commands dispatched to `applyCommand(state, command)`, producing a new state plus a list of events. This is architecturally sound for a server-authoritative online game:

- **Keep:** The command/event pattern is a natural fit for event sourcing. The command vocabulary (200+ typed commands) defines the complete player action API.
- **Keep:** The monthly turn loop in `governing/monthly.ts`, `media/monthly.ts`, `economy/monthly.ts`, `parties/monthly.ts`, etc.
- **Adapt:** Single-player assumed one writer per session. Online requires: (a) queuing player commands within a turn window, (b) server resolving the monthly turn at a scheduled tick, (c) broadcasting resulting events to all session participants.
- **Adapt:** The `hashCanonical` / `deepFreeze` determinism machinery is valuable; expose a canonical state hash per turn for client reconciliation.
- **Adapt:** `parseSaveFile` / `save.ts` becomes server-side session persistence (Postgres/Redis), not browser Dexie.

### `packages/sim/src/agents/`
**Category: 2 — Reusable with multiplayer adaptation**

The NPC agent system (`profile.ts`, `beliefs.ts`, `goals.ts`, `memories.ts`, `relationships.ts`) implements goal-driven politician AI with ideology vectors, relationship edges, political memory, and goal review. This is the backbone of AI politician behavior and is irreplaceable without full reconstruction.

- **Keep:** Agent profile structure, ideology axes, belief/memory/goal primitives
- **Adapt:** Agent resolution (goal review, belief updates) must run server-side in the turn worker, not in the client render loop
- **Adapt:** With real players occupying politician slots, agent AI runs only for NPC politicians; the system already has a `playerId` concept that marks human-controlled politicians

---

## 4. Parties

### `packages/sim/src/parties/`
**Category: 2 — Reusable with multiplayer adaptation**

Covers party contests (`contests.ts`), membership/faction changes (`membership.ts`), platform positions (`platforms.ts`), endorsements (`endorsements.ts`), nomination rules, and intra-party splits. The Terena party model (7 parties, internal factions, differentiated nomination procedures) is complete and tested.

- **Keep:** All party logic and nomination rule variants (RCV, weighted delegates, direct member ballot)
- **Adapt:** Party leadership contests that multiple players might participate in simultaneously need a concurrent submission model (sealed nominations, server resolution)
- **Adapt:** Coalition formation (`politics/coalitions.ts`, `politics/governmentFormation.ts`) must be a multiplayer negotiation workspace, not a single-player solver

---

## 5. Legislature

### `packages/sim/src/legislature/`
**Category: 2 — Reusable with multiplayer adaptation**

The legislature package covers bill lifecycle (`procedure.ts`), whipping (`whip.ts`), caucus management (`caucus.ts`), and policy provisions (`provisions.ts`).

- **Keep:** Bill status machine (drafted → committee → floor → vote → enacted), committee referral, whip logic
- **Adapt:** When a player is an Assembly member, bill introduction and vote choices are live multiplayer actions; server must collect all player votes before resolving a division
- **Adapt:** Caucus whip recommendations must be broadcast to all player members, not just surfaced in a local sidebar

---

## 6. Executive

### `packages/sim/src/executive.ts`, `governing/`
**Category: 2 — Reusable with multiplayer adaptation**

The executive model handles government formation, cabinet composition, ministerial interactions, budget planning, fiscal implementation, and situations/crises (`governing/`).

- **Keep:** Government formation logic, cabinet portfolio assignments, fiscal pressure model
- **Adapt:** If a player is President and others are ministers, cabinet decisions become a shared workspace requiring turn-window negotiation
- **Adapt:** Government formation (`FormGovernmentWorkspace` in the frontend) needs a live multiplayer negotiation session

---

## 7. Courts

### `packages/sim/src/courts/`
**Category: 2 — Reusable with multiplayer adaptation**

Constitutional Court procedure (`procedure.ts`), case decisions (`decisions.ts`), monthly processing (`monthly.ts`), legal content generation (`legalContent.ts`), and court reputation model (`publicReputation.ts`).

- **Keep:** Case lifecycle, judicial vote model, reputation effects
- **Adapt:** If a player holds a justice seat, judicial votes become multiplayer turn actions

---

## 8. Economy

### `packages/sim/src/economy/`
**Category: 2 — Reusable with multiplayer adaptation**

The economy model uses the province-level `CanonicalEconomyScenario` from `terena_economy_2028.json` as seed state, running monthly shocks, sector sensitivity, and fiscal pressure propagation.

- **Keep:** Index-based economy model (output, employment, prices, wages, housing, confidence), sector exposure matrix, provincial differentiation
- **Adapt:** Economy processing runs in the server turn worker; no client-side economic simulation

---

## 9. Foreign Affairs

### `packages/sim/src/foreign/`
**Category: 2 — Reusable with multiplayer adaptation**

Bilateral relations, treaties (`treaties.ts`, `treaty-variants.ts`), crises (`crises.ts`, `crisis-emergence.ts`, `crisis-packages.ts`), domestic politics of foreign states (`domesticPolitics.ts`), and trade shocks.

- **Keep:** Crisis system, treaty ratification pipeline, world country relations model
- **Adapt:** Foreign crisis response is a multiplayer decision if President + cabinet ministers are different players; needs a shared decision workspace with a time limit

---

## 10. NPC Agents / Campaigns / Media

### `packages/sim/src/campaigns/`, `media/`
**Category: 2 — Reusable with multiplayer adaptation**

Campaign system (`situations.ts`, `debates.ts`) covers campaign resource allocation, advertising, polling, GOTV, and debate outcomes. Media system (`monthly.ts`, `articleBody.ts`) generates news articles keyed to events.

- **Keep:** Campaign resource and ground-game model; article generation pipeline
- **Adapt:** Campaign actions from multiple players in the same election need server-side queuing and conflict detection (two players cannot both "visit" the same event slot)
- **Adapt:** Article generation must run server-side; push article events to all session participants via WebSocket feed

---

## 11. Provinces / Maps

### `packages/sim/src/provinces/`, `data/terena_geography.json`
**Category: 2 — Reusable with multiplayer adaptation**

Provincial assemblies, constitutional assembly mechanics, trade shocks, provincial investment, and local leadership. Province geographic/demographic data is in `terena_geography.json` (21 provinces, population, SVG path IDs).

- **Keep:** Provincial political model, constitutional change mechanics, trade-shock propagation
- **Adapt:** Provincial election and assembly mechanics that involve players need the same multiplayer queuing as national assembly votes
- **SVG map data:** Keep. The `svg_path_id` ↔ province ID mapping is used by the frontend map workspace and should transfer to the online client.

---

## 12. Frontend — Vite / React / Hash Routing / GameShell

**Category: 4 — Obsolete (do not port)**

The existing frontend is a single-player Vite + React SPA with hash routing (`#/screen`). The `GameShell` component in `apps/game/src/ui/shell.tsx` has accumulated significant complexity:

- Hash-based routing (`#/home`, `#/assembly`, etc.) is incompatible with a multiplayer session model requiring WebSocket state sync, server-rendered session join flows, and deep-link session URLs.
- The `mode:` state machine (title, select, load, play, scenarioStudio, etc.) is tightly coupled to single-player save/load semantics.
- The `GameShell` component is 870+ lines managing nav, drawers, inspector, search, briefing, attention, and month summary in a single stateful component — appropriate for single-player but incompatible with a server-driven event stream.
- Dexie (IndexedDB) save/load must be replaced by server-side session persistence.

**What to rebuild instead:** See [VISUAL_REFERENCE_STUDY.md](./VISUAL_REFERENCE_STUDY.md) §"Original Lorsain UI Lessons" for the UX concepts worth carrying forward in a new architecture.

---

## 13. CSS Archaeology — Legacy Generations V2–V6 (`legacy.css`)

**Category: 4 — Obsolete**

`apps/game/src/styles/legacy.css` is a ~10,000-line file accumulating CSS from at least six design generations:

| Generation | Shell class(es) | Status |
|-----------|----------------|--------|
| V3 | `v3` | Superseded |
| V5 | `v3 v5` | Superseded |
| V7 | `v3 v5 v7` | Superseded |
| Final | `final` | Superseded |
| Command Navy | `command-navy` | Superseded |
| Diegetic | `diegetic` | Superseded |
| **Contemporary Political Realism** | `shell realism` | **Active** |

The QA report confirms this history: *"`styles.css` ~10k lines stacking V3→V5→V7→final→command-navy→diegetic` quarantined as `styles/legacy.css`."* `legacy.css` is kept in the legacy repo only because it still provides selectors for the hemicycle SVG and certain map internals that have not yet been rebuilt under `shell realism`.

**Decision:** Do not carry any of `legacy.css` into the online repo. If hemicycle or map SVG selectors are needed, extract only those selectors into a focused `hemicycle.css` module. The `tokens.css` / `shell.css` / `desks/*.css` split under `shell realism` is the right model for the online UI's design system foundation — but even that CSS must be rebuilt for the new component architecture rather than copied verbatim.

---

## 14. CSS Design System — `tokens.css`, `shell.css`, `desks/*.css` (Contemporary Political Realism)

**Category: 3 — Conceptually useful, reconstruct**

The final CSS generation establishes the right visual language:

- **`tokens.css`:** CSS custom properties for the Political Realism palette — charcoal/midnight-slate background, warm ivory/brass foreground, glass surfaces, parchment and newsprint materials, Fraunces display / Sora UI typography. **Port the design token values; rebuild the CSS file clean.**
- **`shell.css`:** Shell structural layout (stage column, identity rail, bottom rail, HUD topbar, political drawer). The layout model is correct; the CSS is tightly coupled to single-player component structure. **Reconstruct the layout in the new component system using the same visual outcomes.**
- **`desks/*.css`** (`assembly.css`, `campaign.css`, `home.css`, `institutions.css`, `common.css`): Desk-specific overrides for glass HUD, parchment case files, newsprint lead stories, cabinet portrait rows. **Port the material/surface concepts; reconstruct the selectors.**

---

## 15. Portraits — Procedural SVG

### `apps/game/src/ui/portrait.tsx`
**Category: 3 — Conceptually useful, reconstruct**

The procedural SVG portrait compositor generates modular busts from a seeded hash: skin tone, hair color/style, facial hair, attire by office (civilian/assembly/executive/judicial/campaign), age band, accessory (glasses/lapel). `PORTRAIT_LOCKS` pins portraits for important figures.

**What to carry forward:**
- The `PortraitSpec` schema (skin, hair, attire, accessory, ageBand) is the correct abstraction for a modular portrait system
- Seed-to-spec derivation via `hash32` ensures consistency across sessions
- Attire-keyed-by-office-kind is the right model for a multiplayer game where politicians change roles

**What to reconstruct:**
- The SVG rendering code is explicitly marked as *"interim procedural art, not finished commercial art"* in `asset-spec.md`
- For online, replace the SVG compositor with a proper portrait atlas (semi-realistic editorial busts, as specced in `asset-spec.md`) while preserving the `PortraitSpec` schema
- Server must own the canonical portrait seed assignment so all players see the same portrait for a given politician

---

## 16. Testing / Calibration Infrastructure

### `packages/sim/src/*.test.ts`
**Category: 1 — Directly reusable**

The test suite is extensive and directly tests game logic correctness:
- `determinism.test.ts` — engine produces identical output given identical seed
- `elections.hardening.test.ts` — election math edge cases
- `phase*.test.ts` — phased integration tests covering government formation, constitutional assembly, court balance, budget, persistence, foreign commands, and more

These tests validate the sim engine and must be preserved and run against the online engine package. The testing infrastructure (Vitest, miniWorldBuilder) transfers directly.

---

## 17. Dexie Saves

### `packages/sim/src/save.ts`, `apps/game/src/` (Dexie integration)
**Category: 4 — Obsolete**

Single-player IndexedDB persistence via Dexie. `parseSaveFile` and `SAVE_SCHEMA_VERSION = 26` represent the client-side save format.

**Decision:** Online game state lives on the server. Session saves are server-authoritative JSON blobs in a database (Postgres JSONB or equivalent). `parseSaveFile` logic is reusable as a server-side migration/import utility to allow players to import legacy single-player saves into online sessions (read-only history), but it is not the online persistence layer.

---

## Summary Table

| System | Category | Key Decision |
|--------|----------|-------------|
| World/country bibles (`world_*.json`) | **1** | Import verbatim as content pack |
| Terena data JSONs (28 files) | **1** | Import as scenario seed data |
| Election math (`elections/`) | **2** | Keep algorithms; server-authoritative resolution |
| Sim engine / command pattern (`engine.ts`) | **2** | Excellent fit for event sourcing; adapt for server authority |
| NPC agent AI (`agents/`) | **2** | Run server-side in turn worker only |
| Parties + nominations | **2** | Keep; concurrent submission model for contests |
| Legislature | **2** | Keep; collect player votes server-side |
| Executive / government formation | **2** | Keep; multiplayer negotiation workspace needed |
| Courts | **2** | Keep; judicial votes as multiplayer turn actions |
| Economy | **2** | Keep; server-side only |
| Foreign affairs | **2** | Keep; crisis response as shared workspace |
| Campaigns + media | **2** | Keep; server-side queuing |
| Provinces + geography | **2** | Keep; SVG path IDs transfer to online client |
| Frontend (Vite/React/hash routing/GameShell) | **4** | Do not port; rebuild architecture |
| Legacy CSS V2–V6 (`legacy.css`) | **4** | Do not port; dead code |
| Design tokens + Political Realism CSS | **3** | Port token values; reconstruct CSS files |
| Portrait compositor (`portrait.tsx`) | **3** | Port `PortraitSpec` schema; rebuild SVG/atlas renderer |
| Test suite | **1** | Preserve and run against online engine package |
| Dexie saves | **4** | Obsolete for online; reuse `parseSaveFile` as import-only utility |

---

## Frontend Audit — What to Rebuild, What to Carry Forward

The existing frontend is not portable to the online architecture. This section inventories the UX concepts that proved correct and must be rebuilt from scratch.

### CSS Archaeology — Obsolete, Do Not Touch

The shell class progression `v3 → v5 → v7 → final → command-navy → diegetic → realism` documents the entire design history of a single-player prototype. Each generation's CSS is loaded at startup and partially overridden by later generations. This is not technical debt to pay down — it is archaeology. The online repo must not import any of it.

The final `shell realism` generation is *correct* as a design language but is inseparable from the single-player shell structure. Extract only the token values (palette, typography, materials) and use them to seed a new design system.

### UX Concepts to Rebuild in the Online Client

These patterns have been validated in the single-player version and should inform the online UI design — rebuilt from scratch, not ported:

#### Role-Contextual Navigation
`shell.tsx` implements `contextual(id: Screen)` — navigation items become highlighted when the player currently holds the relevant office (President → Government tab; Assembly member → Assembly tab; Justice → Courts tab; campaign active → Campaign tab). This is the correct UX model for a politician game. Online must rebuild this with server-provided role context delivered via the session state feed.

#### Political Inbox (Attention Drawer)
The "What requires me?" drawer (`attentionOpen` state, `CategorizedAttention`) surfaces required decisions by urgency tier (urgent/soon/info) with direct navigation to the relevant screen. This is a multiplayer-critical pattern: in an online session, the inbox must be driven by server-pushed events, not polled from local state. The concept — an asynchronous political task queue surfaced as a drawer — is proven and must be rebuilt.

#### Entity Inspector
The entity inspector panel (`inspectorOpen`, `EntityInspectorContent`) shows facts about a selected politician, party, bill, law, province, or court case without leaving the current screen. It supports seven entity kinds with contextual fact sheets. This pattern is correct for a dense political simulation and transfers well to a panel/popover in the online client.

#### Dossier / Entity Profile Pattern
Deep-linked entity dossier screens (career, party, bill, court case) with tabbed detail views are the core UX pattern for the game. These are navigational destinations, not drawers. The page-inventory count of 49 surfaces (17 play screens, 15 overlays, 12 Studio tabs) documents how much of the UI is entity-centric. Online must reproduce this richness with server-rendered entity data.

#### Command Palette (Ctrl+K / Global Search)
`searchOpen` state, `ShellSearchEntry` with kind/label/detail/screen, watchlist toggles. Cross-entity search is essential in a simulation with 100+ politicians, 7 parties, 420 assembly seats, 20 provinces, and ongoing legislation. Online rebuild: same interaction pattern, server-backed search index.

#### Map Workspace
`PoliticalMapWorkspace` with province/constituency detail drawer, campaign map layers (Forecast/Polling/Ground Game/Previous), election-night broadcast set. The map-centric workspace for elections and campaigns is a differentiating feature. Online rebuild must handle real-time map updates as other players' campaign actions resolve.

#### Stage Backdrops / Place Centerpiece
Each screen has a keyed environment plate (`stageBackdropFor()` → chamber/campaign/party/court/office-president/etc.). The rule — *"every major screen has a place centerpiece that stays visible"* — is architecturally sound and must survive into the online UI. Backdrops are static assets; online client serves them from CDN.

### Do Not Port: Routing and Shell Structure

- **Hash routing** (`#/screen`, `#/screen/kind/id`): Replace with proper URL routing in the online client
- **`mode:` state machine** (title/select/load/play/scenarioStudio): Replace with session-aware routing (lobby/session/spectate/postgame)
- **`GameShell` as monolith**: The 870-line component that owns nav + search + drawer + inspector + briefing + attention must be decomposed into focused components receiving server state via context/subscription
- **Diegetic stage patterns**: The `stage-backdrop` / `stage-column` layout is correct; the CSS is not portable

---

*Document generated for Lorsain Online Phase 0 planning. Last reviewed: December 2026.*
