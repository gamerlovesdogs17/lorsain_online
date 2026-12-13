# Phase 9A — A House Divided feature inventory (source-backed)

**AHD tip:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`  
**Local clone:** `C:\Users\zydlo\OneDrive\Desktop\AHDGame`  
**License:** PolyForm Noncommercial 1.0.0 (`LICENSE.md`)  
**Status:** Living document — expand as ports proceed. Entries below cite **actual** directories/files.

## Stack overview

| Layer | AHD reality |
| --- | --- |
| App | Next.js App Router monolith (`src/app`), React 19, Tailwind 4 |
| Data | MongoDB (not Postgres) |
| Rules | Portable `rules.ts` modules under `src/lib/**` (plain data in/out) |
| Simulation | Ordered turn pipeline `src/simulation/engine` + `src/simulation/phases` |
| Headless | `scripts/sim/runWorld.ts`, `worldsimPlan.ts`, `cloneWorld.ts`, many scenario fixtures |
| NPCs | **NPP** (non-player politicians) under `src/lib/npp`, autonomy under `src/lib/nppAutonomy` (v3/v5/v6) |
| Rust | Present (`rust/`) — verify per-feature whether critical; most political rules appear TypeScript |

## Major systems (evidence)

### 1. NPP generation & lifecycle — **implemented**

- `src/lib/npp/generator.ts`, `mortality.ts`, `nameGenerator.ts`, `historicalRosters.ts`, `mergeNppCap.ts`
- Party/roster subtrees: `src/lib/npp/party/`, `src/lib/npp/rosters/`
- Action AI: `src/lib/npp/actionAi.ts`, `actionPoints.ts`, `actionSignals.ts`, `ceoArchetype.ts`

### 2. NPP autonomy / government AI — **implemented (deep)**

- Engine versions / flags: `src/lib/nppAutonomy/engineVersion.ts`, `featureFlag.ts`, `levels.ts`
- Government: `processNppGovernment.ts`, `formNppCabinet.ts`, `governingAgenda.ts`, `governingArchetype.ts`, `ministerialGovernance.ts`, `oppositionBehavior.ts`
- Legislation selection: `selectNppBill.ts`, `proposeNppNationalBill.ts`, …
- Career / placement (v6 rules): `v6/rules/careerLadder.ts`, `candidatePlacement.ts`, `actionCadence.ts`, `governmentWhip.ts`, `oppositionBattles.ts`
- Tier scheduling: `tier1DecisionSchedule.ts`, `tier1DecisionClaim.ts`

### 3. Player / political actions — **implemented**

- `src/lib/actions/` — `officePoolTopUp.ts`, `campaignActionPrices.ts`, `officeBonusRegistry.ts`, `loadRecommendations.ts`, `rules.ts`
- Distinct from Lorsain’s monthly 5-action allowance; AHD uses richer office pools / priced campaign actions

### 4. Influence — **implemented**

- `src/lib/influence/rules.ts`, `simpleInfluence.ts`, `executor.ts`, `partyExecutor.ts`, `calculator.ts`

### 5. Campaigns & elections — **implemented (broad)**

- `src/lib/campaigns/`, `campaignManager/`, `campaignTargeting/`, `canvassing/`
- `src/lib/elections/` including `forecast/rules.ts`, `resolution/electionResolution.ts`, primary regional rules
- Many country-specific electoral modes (FPTP, PR, Electoral College, etc.) — **US/Cold-War oriented; do not port blindly into Terena STV/presidential RCV**

### 6. Congress / legislature — **implemented**

- `src/lib/congress/`, `src/lib/legislature/`, `src/lib/legislation/`, `src/lib/politicalLegislation/`
- Whip: `src/lib/partyWhips/`
- NPC SC chair: `src/lib/congress/npcscChair/`
- Bill lifecycle rules: `src/lib/turn/billLifecycle/rules.ts`

### 7. Cabinet / executive — **implemented**

- `src/lib/cabinet/rules.ts`, `cabinet/directives/rules.ts`
- NPP appointments: `appointNppPresident.ts`, `appointNppPrimeMinister.ts`, `formNppCabinet.ts`

### 8. Parties / caucuses — **implemented**

- `src/lib/parties/`, `src/lib/caucus/`, `src/lib/coalitions/`

### 9. News / events / media — **implemented**

- `src/lib/news/`, `src/lib/events/`, `src/lib/politicalMedia/`, `src/lib/mediaEditorial/`

### 10. Economy / corporations / markets — **implemented (very large)**

- `src/lib/economy/`, `corporations/`, `market/`, `banking/`, `bonds/`, `stockExchange/`, `unions/`, …
- **Recommendation:** inventory fully; port selectively — not a wholesale corporate/Cold-War import

### 11. Headless simulation — **implemented**

- `scripts/sim/runWorld.ts`, `worldsimPlan.ts`, `cloneWorld.ts`, `planWorldsim.ts`
- Turn engine: `src/simulation/engine/turnEngine.ts`, `turnPhaseRuntime.ts`, phases under `src/simulation/phases/`

### 12. Frontend / UX — **implemented**

- `src/components/`, `src/lib/charts/`, `src/lib/maps/`, `src/lib/ui/`, `src/lib/sidebarWidgets/`, `src/lib/clientShell/`
- Design docs: `docs/` (design system)

### 13. Admin / config / automation policy — **implemented**

- `src/lib/admin/`, `src/lib/gameConfig/`, `src/lib/automationPolicy/`, `src/lib/settings/`

### 14. Career / achievements / retention — **implemented**

- `src/lib/careerPosts/`, `src/lib/achievements/`, `src/lib/retention/`, `src/lib/onboarding/`

## Docs vs code

README claims (eras 1953–2027, 25 countries, Discord bot, MCP, etc.) are reflected in substantial `src/lib` trees (`era/`, `countries/`, `discord/`, `publicApi/`). Treat each as **implemented unless a specific subtree proves stubbed** during port evaluation.

## Out of scope for blind port

- Cold War / multi-country / military theaters as a block
- MongoDB document model wholesale
- US Electoral College / primaries as Terena defaults
- Paid Patreon / casino / VPN product surfaces unless separately justified

## Lorsain counterparts already present (do not reinvent)

Full file-level inventory: [`LORSAIN_SYSTEMS_INVENTORY.md`](./LORSAIN_SYSTEMS_INVENTORY.md) (snapshot @ `2fb50a74…`, annotated with Phase 9+).

| Concern | Lorsain evidence |
| --- | --- |
| NPC agent identity | `packages/db/src/schema/npc-agents.ts` |
| Monthly NPC decisions | `npc-agents-authoritative.ts` → `runMonthlyNpcAgentPass` |
| Relationships | `npc_agent_relationships` + public standing + endorsement requests |
| Action allowances | `politician_action_allowances` / monthly ledger |
| Legislative NPC intro | `npc-introduce.ts` |
| Headless advance (Phase 9) | `processing-advance.ts`, `pnpm sim:headless` |
| Autonomy config (Phase 9) | `sim-core/npc-autonomy.ts` → `world_state.metadata.npcAutonomy` |
