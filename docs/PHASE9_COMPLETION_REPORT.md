# Phase 9 — Completion report (in progress)

**Branch:** `phase9/competitive-upgrade`  
**Baseline Lorsain tip:** `2fb50a74b4edb25c12a3d5661d37b7f00000d02c`  
**Prior foundation tip:** `f73d678` / `c4ed75c`  
**AHD reference tip:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`  
**Production:** not deployed; Render not resumed; auto-deploy off  
**Branding:** Concept B already approved — retained

## Wave status (9A–9M)

| Wave | Theme | Status | Notes |
| --- | --- | --- | --- |
| 9A | Audit / inventory / porting matrix | **Done** | Living docs; inventories exhaustive at directory+key-file level |
| 9B | Visual benchmarking | **In progress** | Source inspection + first DueSoon stripe port; live AHD screenshots pending bootstrap |
| 9C | Player engagement / agenda | **Partial** | Role-adaptive agenda + urgency stripe; not yet full political desk |
| 9D | NPC autonomy / career | **Partial** | Autonomy, career intents, filings, **full office seniority**, **tiered schedule** |
| 9E | Relationships / endorsements | **Partial** | Affinity + **authoritative ideology** + endorsement integrity; negotiations thin |
| 9F | Political actions depth | **Scaffold** | Action costs on endorsements; broader action set TBD |
| 9G | Campaigns | **Design** | `CAMPAIGN_SYSTEM_DESIGN.md` — implementation pending |
| 9H | Party / caucus | **Research** | Inventory only |
| 9I | Government / opposition | **Research** | `GOVERNMENT_AND_OPPOSITION_AI.md` |
| 9J | News / living world | **Partial** | Endorsement/filing news; significance thresholds TBD |
| 9K | Economy / interest groups | **Research** | Selective adaptation deferred |
| 9L | Headless / balance | **Partial** | 3-month smoke; worker parity + sim clock not certified |
| 9M | Multiplayer certification | **Not started** | Preserve Phase 8 baseline |

## Foundation corrections (continuation mandate)

| Item | Status |
| --- | --- |
| 1.1 Authoritative human ideology | **Done** — `ideology-resolution.ts`; humans use policy positions |
| 1.2 Endorsement integrity | **Done** — ownership, pause, cost, cooldown, contexts, no false attribution |
| 1.3 Complete office seniority | **Done** — `office-seniority.ts` + bulk scheduler |
| Tiered NPC scheduling | **First cut** — sim-core tiers + monthly wiring |
| Visual benchmarking | **Started** — docs + agenda stripe |

## Documents (required continuation set)

- `docs/phase9/NPC_DECISION_SCHEDULING.md`
- `docs/phase9/CAMPAIGN_SYSTEM_DESIGN.md`
- `docs/phase9/RELATIONSHIP_INTEGRITY.md`
- `docs/phase9/HEADLESS_WORKER_PARITY.md`
- `docs/phase9/VISUAL_PORTING_REGISTER.md`
- `docs/phase9/GOVERNMENT_AND_OPPOSITION_AI.md`
- Updated `VISUAL_BENCHMARK_REPORT.md`, `THIRD_PARTY_CODE_REGISTER.md`

## Incomplete / next

- Event-driven NPC decisions mid-month
- Campaign desk + targeting implementation
- Injected simulation clock for headless deadlines
- Live AHD screenshots after bootstrap
- Government/opposition agenda AI
- Long-horizon election-cycle certification

**Do not** merge to master, deploy, or begin Phase 10.
