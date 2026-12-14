# Phase 9A — A House Divided feature inventory (source-backed)

**AHD tip:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`  
**Local clone:** `C:\Users\zydlo\OneDrive\Desktop\AHDGame`  
**Package:** `a-house-divided@1.21.0`  
**License:** PolyForm Noncommercial 1.0.0 (`LICENSE.md`)  
**Evidence:** filesystem + source inspection (not README alone). Exhaustive exploration folded 2026-12-13.

## Stack overview

| Layer | AHD reality |
| --- | --- |
| App | Next.js App Router monolith (`src/app`, ~1.5k API routes), React 19, Tailwind 4 |
| Data | MongoDB |
| Domain | `src/lib` (~215 top-level system dirs) |
| Simulation | `src/simulation/engine` + `src/simulation/phases` (~165 named turn phases) |
| Worker | `scripts/turn-worker.ts` → `src/lib/cron.ts` → `turnSystem.ts` |
| Headless | `scripts/sim/runWorld.ts`, worldsim MCP, calibration reports |
| NPCs | **NPP** — `src/lib/npp`, `nppAutonomy` (off…v6), `src/lib/turn/npp` |
| Rust | `rust/producer-market-*` — **accelerator for producer-market clearing**; politics/elections/NPP are TypeScript. JS fallback exists |
| Tests | ~7.5k colocated `*.test.ts` + Playwright `tests/e2e` |

## Major systems (evidence)

### 1. NPP generation, turn behavior & autonomy — **fully implemented**

| Area | Paths |
| --- | --- |
| Autonomy gate | `nppAutonomy/levels.ts`, `featureFlag.ts` (`off`…`v6`) |
| Governing brain | `processNppGovernment.ts`, `formNppCabinet.ts`, `governingAgenda.ts`, `ministerialGovernance.ts`, `selectNppBill.ts` |
| v5/v6 rules | `v5/rules/governingGoals.ts`; `v6/rules/` (career ladder, whip, FX, candidate placement, action cadence, …) |
| Turn NPP | `turn/nppBehavior.ts`, `turn/npp/` (~184) — election entry, bill voting, corp decisions |
| Action AI | `npp/actionAi.ts`, `actionPoints.ts` |
| Lifecycle | `npp/generator.ts`, `mortality.ts`, rosters/party subtrees |

**Note:** Foreign-policy planner supports **shadow mode** (audit without mutate) — partial by design, not missing.

### 2. Player / political actions — **fully implemented**

- `src/lib/actions/rules.ts`, `executeAction.ts`, `recommendations.ts`, `pollCommission.ts`
- `officePoolTopUp`, campaign action prices, office bonuses
- Turn: `actionRefresh.ts`, `partyActionGeneration.ts`, `nppActionProcessing.ts`
- **Engagement hub:** `/dashboard` is a **stub redirect to `/profile`** — real loop is profile + domain pages + `sidebarWidgets`

### 3. Influence / relationships / negotiation — **implemented** (no separate negotiation engine)

- `src/lib/influence/` — `simpleInfluence.ts`, `executor.ts`, `partyExecutor.ts`
- `db/repositories/nppRelationships.ts`; caucus relationship maintenance turn
- Debates: `src/lib/debate/`; coalitions: `src/lib/coalitions/`; alignment (Cold War sphere): `src/lib/alignment/`
- `politicalOperations/` is **thin** (`racePresence.ts`); UI under `app/political-operations/`

### 4. Campaigns / elections / polling — **fully implemented (very large)**

- `src/lib/elections/` (~440) — engine, resolution, scheduling, multi-mode formulas (FPTP, PR/STV, AMS, EC, …)
- `campaigns/`, `campaignManager/`, `campaignTargeting/`, `canvassing/`
- Polls = **player-commissioned actions** (`pollCommission.ts`, `granularPollPayload.ts`), not a continuous standalone poll market
- Forecast helper: `elections/forecast/rules.ts` (small)
- **Do not port US/Cold-War electoral modes blindly into Terena STV + presidential RCV**

### 5. Legislature / congress — **fully implemented**

- `legislature/` (~145), `congress/` (~109), `politicalLegislation/` (~74) catalog + modern-era laws
- `turn/billLifecycle/engine.ts`; whip: `partyWhips/`; leadership elections in congress
- `src/lib/legislation/` is **small** (tax mapping helpers) — not the main bill system

### 6. Executive / cabinet / presidential — **fully implemented**

- Bulk: `cabinet/`, `government/`, `governorOffice/`, `impeachment/`, `scotus/`
- Thin: `executive/` (`actsLedger.ts`, announcements)
- UI: `app/whitehouse/`, `app/president/`, `components/cabinet/`
- NPP: `appointNppPresident.ts`, `appointNppPrimeMinister.ts`, `formNppCabinet.ts`

### 7. Parties / caucuses / leadership — **fully implemented**

- `parties/` (~156), `caucus/`, `partyWhips/`, `partyAnalytics/`, `politicalStrength/`
- Turn: `partyOrgTurn`, GOTV, state/national party elections, UK leadership challenges, …
- Whip defiance, caucus health, merge/renewal

### 8. News / events / living world — **fully implemented (content-heavy)**

- `news/`, `events/pree/` (~85), `events/worldEvents/`, `crises/` (~227), `livingConflict/` (~127)
- Media: `mediaEditorial/`, `politicalMedia/`, `mediaOperatingModels/`, `mediaRegulation/`
- Turn phases: player random events, world events, crisis v1/v2, living conflict processTurn

### 9. Economy / corporations / markets — **fully implemented**; interest groups **not first-class**

- `corporations/` (~964), `market/producerMarket/` (~251), `economy/`, `turn/corporation/` (~300)
- Banking, bonds, forex, central bank, budget, ledger, unions
- Rust accelerates producer-market settlement (`rustBridge.ts`)
- **No `InterestGroup` module/type found.** Closest: unions, `societyPressures`, NPP `businessInterest` rule, lobbying pools

### 10. Headless / turn ordering / workers — **fully implemented**

- Canonical phases: `simulation/phases/turnPhaseNames.ts` (~165)
- Registry adapters + parallelism: `turnPhaseRegistry.ts`
- Engines: `turnEngine.ts`, `turnPhaseRuntime.ts`, independent recovery
- Worker: `scripts/turn-worker.ts` (`CRON_OWNER=worker`); subhour ticks under `turn/subhour/`
- Sim harness: `scripts/sim/*`, `src/lib/sim/` (forceFullAutonomy, actor coverage, telemetry)

### 11. Frontend component packs — **implemented** (product UI, not a standalone design system)

| Area | Path |
| --- | --- |
| Primitives | `components/ui/` |
| Charts | `components/charts/`, `lib/charts/` (parliament seating, vote-split) |
| Maps | `components/maps/` |
| Elections / campaign | `components/elections/`, `components/campaign/` |
| Corp / metrics | `components/corporation/` (~311), `components/metrics/` |
| Widgets | `components/sidebarWidgets/` |
| Admin | `components/admin/` (~243) |
| Dashboard | **Missing** — `app/dashboard/page.tsx` redirects to `/profile` |

### 12. Admin / config — **fully implemented**

- `lib/admin/` (~468) — bootstrap, reset, seed, diagnostics, economy reset
- `app/control/`, `gameConfig/`, large `db/types/gameConfig.ts`
- Scripts: `scripts/seed/`, `world/bootstrap-full.ts`, architecture ratchets

### 13. Testing / diagnostics — **heavy**

- Colocated Vitest across turn/elections/corps/nppAutonomy
- Playwright e2e; seedDiagnostic drift/conformance; `architecture:audit`
- Producer-market `rustNativeParity.test.ts`

### 14. Career / achievements / retention — **implemented**

- `careerPosts/`, `achievements/`, `retention/`, `onboarding/`

## Confirmed stubs / caveats (docs vs code)

| Expectation | Reality |
| --- | --- |
| Player “dashboard” | Stub redirect → `/profile` |
| Interest groups as factions | **Not found** — unions / pressures / lobbying instead |
| Political operations domain | Thin lib + UI |
| NPP foreign policy | Live + **shadow** modes |
| Rust economy | Optional accelerator; JS path exists |
| “25 countries” | Verify per seed/preset under `lib/countries`, not README alone |

## Out of scope for blind port

- Cold War / multi-country / military / living-conflict theaters as a block
- MongoDB document model wholesale
- US Electoral College / primaries as Terena defaults
- Corporate/producer-market stack wholesale (incl. Rust)
- Paid Patreon / casino / VPN product surfaces unless separately justified

## Lorsain counterparts (do not reinvent)

Full Terena inventory: [`LORSAIN_SYSTEMS_INVENTORY.md`](./LORSAIN_SYSTEMS_INVENTORY.md).

| Concern | Lorsain evidence |
| --- | --- |
| NPC agents | `schema/npc-agents.ts`, monthly pass, Phase 9 autonomy/career |
| Relationships | affinity tables + public standing + endorsement requests |
| Actions | monthly 5-action allowances (not AHD daily office pools) |
| Legislature / executive | authoritative Terena services |
| Headless | `processing-advance` + `pnpm sim:headless` |
| News | audit-derived feed (+ NPC events) |
