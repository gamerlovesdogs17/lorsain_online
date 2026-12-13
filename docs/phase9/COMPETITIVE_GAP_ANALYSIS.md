# Phase 9A — Competitive gap analysis (Lorsain vs AHD)

**Lorsain tip:** `phase9/competitive-upgrade` (see `BASELINE.md`; advances with commits)  
**AHD tip:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`

| Feature area | AHD | Lorsain (Phase 8 → 9 start) | Gap | Gameplay value | Recommendation |
| --- | --- | --- | --- | --- | --- |
| Portable rules modules | Extensive `rules.ts` plain-data modules | `@lorsain/sim-core` growing (STV, economy, **new** autonomy/career/affinity) | Still fewer pure modules than AHD | High for sim tooling | **Hybrid** — continue extracting rules into sim-core |
| Ordered turn phases | `simulation/engine` + phase registry | Hourly sim-worker; **shared** `processing-advance` (Phase 9) | Less modular phase resume/diagnostics than AHD | High | **Adapted port** of phase runtime patterns |
| Headless world sim | `scripts/sim/runWorld*` | **`scripts/sim/run-headless.mjs`** + diagnostics (Phase 9 scaffold) | Needs scenario presets + long-horizon balance runs | Critical | **Adapted port** — expand scenarios |
| NPP / NPC autonomy | Deep `npp` + `nppAutonomy` v0–v6 | Profiles/goals/memories/relationships + monthly pass; **new** autonomy config + career intents | Still thin vs AHD cabinet/whip/opposition AI | Critical | **Adapted port** — deepen decisions; do not discard existing agent tables |
| Action economy | Rich office pools / priced campaign actions | 5 political actions / in-game month | Between-election engagement thinner | Critical | **Hybrid** — keep monthly model; add role-gated opportunities |
| Influence / relationships | Dedicated influence executor | **`npc_agent_relationships`** + public signal helpers + affinity rules | Player↔NPC negotiation UX incomplete | Critical | **Hybrid / deepen** — not greenfield |
| Campaign depth | Campaign manager, targeting, canvassing | Filings, races, basic campaign pages | Strategy shallow mid-cycle | High | **Adapted port** compatible with STV/presidential |
| Polling UX | Granular polls, forecasts | Polling pages + viz; often empty | Needs generative public polls + trends | High | **Hybrid** — preserve hidden truth |
| Legislative strategy | Whips, bill lifecycle tooling | Authoritative Terena legislature + viz | Missing whip/coordination UX | High | **Hybrid** |
| Executive / ministers | Directives, NPP cabinet AI | Appoint/dismiss, programme, Court, censure | Ministers under-specified as playable roles | High | **Hybrid** |
| Party organization | Build-org, whip, analytics | Sectioned party IA + leadership challenges | Leader tools thin | High | **Adapted port** |
| News / living world | News + events + media | Communications exist; sparse auto-reporting | World feels quiet offline | Critical | **Adapted port** of event templates |
| Economy / corps / markets | Full corporate sim | Phase 7.1 calibrated stats + monthly econ | Broader corp sim out of scope initially | Medium–Low near-term | **Defer** wholesale |
| Frontend charts/shell | Mature chart/map/widget library | Phase 8 viz + shell | Density still admin-like in places | High | **Adapted port** into Concept B tokens |
| Multiplayer integrity | Alt detection, automation policy | Strong pause gates, ownership trigger, integrity suites | Must not regress Phase 8 50/50 | Critical | **Retain** Lorsain protections |
| Branding | AHD logo | Concept B hemicycle **approved** | N/A | — | **Retain** Concept B |

## Classification key

Direct port · Adapted port · Hybrid · Replace · Retain · Reject · Defer
