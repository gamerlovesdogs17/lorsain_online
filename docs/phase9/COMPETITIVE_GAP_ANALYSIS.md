# Phase 9A — Competitive gap analysis (Lorsain vs AHD)

**Lorsain tip:** `2fb50a74…` on `phase9/competitive-upgrade`  
**AHD tip:** `10b65b6c…`

| Feature area | AHD | Lorsain (Phase 8) | Gap | Gameplay value | Recommendation |
| --- | --- | --- | --- | --- | --- |
| Portable rules modules | Extensive `rules.ts` plain-data modules | Domain services in `@lorsain/db` + content packages | Rules harder to reuse in headless/browser | High for sim tooling | **Hybrid** — introduce rules modules for new systems; migrate hot paths gradually |
| Ordered turn phases | `simulation/engine` + phase registry | Hourly sim-worker with early returns on pause | Less modular phase resume/diagnostics | High | **Adapted port** of phase runtime patterns |
| Headless world sim | `scripts/sim/runWorld*` | Limited QA scripts; no multi-year headless loop | Cannot balance long horizons offline | Critical | **Adapted port** of worldsim planner/runner concepts |
| NPP / NPC autonomy | Deep `npp` + `nppAutonomy` (career, whip, bills, cabinet, opposition) | NPC traits, legislative intro, voting, leadership contests, population inactivity | NPCs lack career ladder, cadence, opposition strategy, configurable autonomy levels | Critical | **Adapted port** of autonomy decision schedules + career ladder; map to Terena offices |
| Action economy | Rich office pools / priced campaign actions | 5 political actions / in-game month | Between-election engagement thinner | Critical | **Hybrid** — keep monthly model; add role-gated opportunities/events without daily grind |
| Influence / relationships | Dedicated influence executor | Minimal / absent as first-class system | Negotiation feels hollow | Critical | **Adapted port** of influence rules into Postgres schema |
| Campaign depth | Campaign manager, targeting, canvassing, field offices | Filings, races, basic campaign pages | Strategy shallow mid-cycle | High | **Adapted port** of campaign actions compatible with STV/presidential |
| Polling UX | Granular polls, forecasts | Polling pages + viz; often empty | Needs generative public polls + trends | High | **Hybrid** — keep hidden truth; improve published poll generation/UI |
| Legislative strategy | Whips, committees (US), bill lifecycle tooling | Authoritative Terena legislature + viz | Missing whip/coordination UX & mid-process play | High | **Hybrid** — Terena procedures + AHD coordination UX patterns |
| Executive / ministers | Directives, performance, NPP cabinet AI | Appoint/dismiss, programme, Court, censure | Ministers under-specified as playable roles | High | **Hybrid** — portfolio decisions tied to existing levers |
| Party organization | Build-org, whip, analytics | Sectioned party IA + leadership challenges | Leader tools thin | High | **Adapted port** of leader responsibilities |
| News / living world | News + events + media editorial | Communications exist; sparse auto-reporting | World feels quiet offline | Critical | **Adapted port** of event/news templates from authoritative state |
| Economy / corps / markets | Full corporate sim | Phase 7.1 calibrated stats + monthly econ | Broader corp sim out of scope initially | Medium–Low near-term | **Defer** wholesale; **select** interest-group hooks later |
| Frontend charts/shell | Mature chart/map/widget library | Phase 8 viz + shell | Density/hierarchy still admin-like in places | High | **Adapted port** of chart/dashboard components into Lorsain design tokens (Concept B mark kept) |
| Multiplayer integrity | Alt detection, audit, automation policy | Strong pause gates, ownership trigger, integrity suites | Must not regress Phase 8 50/50 baseline | Critical | **Retain** Lorsain protections; borrow AHD audit patterns carefully |
| Branding | AHD logo | Concept B hemicycle **approved** | N/A | — | **Retain** Concept B; do not re-open logo selection |

## Classification key used in PORTING_MATRIX

Direct port · Adapted port · Hybrid · Replace · Retain · Reject · Defer
