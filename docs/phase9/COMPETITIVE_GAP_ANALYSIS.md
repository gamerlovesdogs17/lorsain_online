# Phase 9A — Competitive gap analysis (Lorsain vs AHD)

**Lorsain tip:** `phase9/competitive-upgrade` (living; inventory snapshot `2fb50a74…`)  
**AHD tip:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`  
**Lorsain detail:** `LORSAIN_SYSTEMS_INVENTORY.md`

| Feature area | AHD | Lorsain | Gap | Gameplay value | Recommendation |
| --- | --- | --- | --- | --- | --- |
| Portable rules modules | Extensive `rules.ts` | Growing `@lorsain/sim-core` (STV, economy, autonomy, career, affinity, endorsement AI) | Fewer pure modules than AHD | High | **Hybrid** |
| Ordered turn phases | `simulation/engine` | Hourly worker + shared `processing-advance` | Less modular phase diagnostics | High | **Adapted port** patterns |
| Headless world sim | `scripts/sim/runWorld*` | `pnpm sim:headless` + `lorsain_phase9_sim` smoke | Scenario presets + multi-cycle balance | Critical | **Expand** |
| NPP / NPC autonomy | `npp` + `nppAutonomy` v0–v6 | Agents + monthly pass + autonomy levels + career intents/filings + admin control | Cabinet/whip/opposition AI still thin | Critical | **Adapted port** deepen |
| Action economy | Office pools / priced actions | 5 actions / month + agenda opportunities | Between-election strategy still light | Critical | **Hybrid** — keep monthly |
| Influence / relationships | Influence executor | Affinity DB + public standing + endorsement requests | Negotiation/commitments incomplete | Critical | **Hybrid / deepen** |
| Campaign depth | Manager, targeting, canvassing | Filings + 7 campaign actions + pages | Mid-cycle strategy shallow | High | **Adapted port** (STV/RCV) |
| Polling UX | Granular polls/forecasts | Polling desk + viz | Generative trends / density | High | **Hybrid** |
| Legislative strategy | Whips, lifecycle tooling | Authoritative Terena legislature | Whip/coordination UX | High | **Hybrid** |
| Executive / ministers | Directives, NPP cabinet AI | Appoint/dismiss, programme, censure | Minister playable depth | High | **Hybrid** |
| Party organization | Build-org, whip, analytics | Phase 8 IA + leadership contests | Leader tool substance | High | **Adapted port** |
| News / living world | PREE/world events/crises/living conflict + media | Audit feed + NPC endorsement/filing headlines | Event/crisis depth far thinner | High | **Adapted port** selective templates — not full crisis theater |
| Interest groups | **No first-class InterestGroup** (unions/pressures) | Deferred Phase 5C | Same conceptual gap on both sides | Medium | **Defer**; do not invent AHD IG module |
| Player “dashboard” | `/dashboard` → `/profile` stub | Role-adaptive `/agenda` | Lorsain already ahead of AHD stub | High | **Retain/deepen agenda** — do not copy AHD redirect |
| Economy / corps / markets | Full corporate sim | Phase 7.1 calibrated stats | Wholesale corp out of scope | Low near-term | **Defer** |
| Frontend charts/shell | Mature library | Phase 8 viz + Concept B | Density still admin-like in places | High | **Adapted port** tokens |
| Multiplayer integrity | Automation policy | Pause gates, ownership, Phase 8 50/50 | Must not regress | Critical | **Retain** |
| Branding | AHD logo | Concept B approved | — | — | **Retain** |
| Foreign / subnational / courts play | Broad | Deferred Phase 5C | Out of Terena near-term scope | — | **Reject / defer** |
| Ideology-change penalties | Present in AHD forms | Stubbed/disabled by design | Do not reintroduce without approval | — | **Retain disabled** |

## Classification key

Direct port · Adapted port · Hybrid · Replace · Retain · Reject · Defer
