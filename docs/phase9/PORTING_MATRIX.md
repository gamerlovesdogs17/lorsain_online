# Phase 9A — Porting matrix

Prioritized adaptation decisions. Update status as work lands.

| ID | Feature | Recommendation | Priority | License OK | Terena fit | Status |
| --- | --- | --- | --- | --- | --- | --- |
| P9-M01 | Headless worldsim (`scripts/sim`) | Adapted port | Tier 1 | Yes (PolyForm NC) | Yes | **Scaffold implemented** |
| P9-M02 | Shared processing advance | Adapted port | Tier 1 | N/A (Lorsain extract) | Yes | **Implemented** |
| P9-M03 | Autonomy levels + career ladder | Adapted port | Tier 1 | Yes | Map to Terena offices | **Rules + monthly wiring** |
| P9-M04 | NPP action AI / action cadence | Adapted port | Tier 1 | Yes | Yes | Planned |
| P9-M05 | Influence / relationship executor | Hybrid deepen | Tier 1 | Yes | Yes | **Affinity rules + existing tables** |
| P9-M06 | Agenda / engagement dashboard | Hybrid | Tier 1 | Yes | Yes | **First pass implemented** (AHD `/dashboard` is itself a stub→profile) |
| P9-M07 | Chart / map / card UI primitives | Adapted port | Tier 1 | Verify asset licenses | Theme to navy/steel/gold | Planned |
| P9-M08 | Campaign actions / targeting | Adapted port | Tier 2 | Yes | STV + presidential RCV | Planned |
| P9-M09 | Published polling generation + UX | Hybrid | Tier 2 | Yes | Preserve hidden truth | Planned |
| P9-M10 | Party whip / leader tools | Hybrid | Tier 2 | Yes | Per-party rules | Planned |
| P9-M11 | News/event auto-reporting | Adapted port | Tier 2 | Yes | From authoritative events | **NPC audit events in feed**; templates still thin |
| P9-M12 | Ministerial directives tied to levers | Hybrid | Tier 2 | Yes | Existing portfolios | Planned |
| P9-M13 | Career posts / reputation | Adapted port | Tier 2 | Yes | Purpose-bound metrics only | Planned |
| P9-M14 | Caucus substance | Hybrid | Tier 2 | Yes | Existing factions | Planned |
| P9-M15 | Corporate / market / Cold War stack | Defer / Reject bulk | Tier 3+ | Yes | Poor fit wholesale | Deferred |
| P9-M16 | Interest groups / unions subset | Defer then select | Tier 3 | Yes | Political economy | Deferred — **AHD has no InterestGroup type**; closest = unions/pressures/lobbying |
| P9-M17 | Mongo schemas / Next API surface | Reject | — | — | Postgres+existing APIs | Reject |
| P9-M18 | Daily action resets | Reject | — | — | Conflicts monthly model | Reject |
| P9-M19 | Concept B mark | Retain | — | — | Approved | Done |
| P9-M20 | Phase 8 integrity / ownership triggers | Retain | — | — | Mandatory | Done |

## Stakeholder approval gates

- Fundamental Terena electoral/constitutional rule changes
- Replacing Phase 7.1 economic calibration wholesale
- Any commercial/public distribution implications of PolyForm NC imports
