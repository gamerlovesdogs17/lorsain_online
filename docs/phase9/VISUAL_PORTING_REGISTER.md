# Phase 9 — Visual porting register

**AHD revision:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`  
**License:** PolyForm Noncommercial 1.0.0 — Required Notice: Copyright Lakeside Games (https://lakesidegames.net)  
**Brand constraint:** Preserve Lorsain Concept B mark and navy/steel/gold tokens. Restyle AHD ports; do not import AHD theme wholesale.

## Implemented this milestone

| Source (AHD) | Port | Lorsain target | Why | Adapters | Status |
| --- | --- | --- | --- | --- | --- |
| `components/sidebarWidgets/bodies/DueSoonBody.tsx` | Urgency stripe + countdown pattern | `apps/web/src/components/agenda/AgendaDueItem.tsx` + `shell.css` | Makes deadlines scannable; AHD’s stripe+kind+title hierarchy beats flat admin lists | AgendaItem → urgency enum | **Landed** (stripe; countdown TBD) |

## Priority queue (component-level)

| # | AHD source | AHD behaviour | Lorsain equivalent | Why better | Data adapters | Styling | Deps | Gameplay benefit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `sidebarWidgets/bodies/DueSoonBody.tsx` + `lib/sidebarWidgets/dueSoon/*` | Ranked deadlines with turn/hour remaining | Agenda urgent lists | Instant triage | Map election windows, vote closesAt → due items | Concept B accent stripe | none beyond Next Link | Players act on deadlines without hunting pages |
| 2 | `sidebarWidgets/bodies/OfficeDashboardBody.tsx` + MiniCharts Meter | Compact office vitals + deep links | Agenda executive block | Dense but readable office desk | President/minister pending bills | Replace AHD meters with lo- tokens | none | Executive players see responsibilities at a glance |
| 3 | `influence/InfluencePanelShared.tsx`, `InfluenceQueue.tsx` | Queued political asks with context | `PoliticianActions.tsx` | Separates request kinds; queue prevents spam UX | Endorsement contexts already in API | lo-btn / lo-card | client state | Meaningful NPC interaction |
| 4 | `campaign/*` campaign desk panels | Resource, targeting, activity in one composition | `CampaignPanel.tsx` / campaign routes | Strategy desk vs form dump | Campaign allowances, published polls | Concept B | charts optional | Campaign depth (9G) |
| 5 | `party-hub/*`, `parties/*` | HQ with org actions | Party pages | Leadership feels like a role | Party memberships, contests | Concept B | — | Party gameplay (9H) |
| 6 | `legislature/*`, `bills/*`, `parliamentary/*` | Floor / bill drama presentation | Assembly bill pages | Proceedings feel political | Votes, whips, amendments | Concept B | — | Legislative engagement |
| 7 | `cabinet/*` | Portfolio directives UI | Executive/cabinet pages | Ministries look active | Cabinet appointments | Concept B | — | Ministerial depth (9I) |
| 8 | `news/*` | Editorial rhythm, significance | `PoliticalNewsFeed.tsx` | Less log-dump, more newspaper | auditLog event types | Concept B | — | Living world (9J) |
| 9 | `charts/*`, `lib/charts/*` | Seat maps, hemicycle, meters | Existing hemicycle in sim-core | Visual literacy for STV | Party seat data | Concept B | d3? only if needed | Election readability |
| 10 | `character/*`, `profile/*`, `alignment/*` | Dossier identity | Politician profile | Political identity first | Policy positions, public relationship bands | Concept B | — | Relationship UX |

## Rejected / deferred as wholesale import

- AHD dark-default shell / purple accents — conflicts with Concept B
- US-specific redistricting / Senate class diagrams — wrong institutions
- KeirPet / experimental side tray — novelty without Terena fit
- Full SideTray widget editor — high complexity; port individual bodies first

## Screenshot status

Live AHD screenshots not captured in this milestone (full bootstrap needs Mongo seed + env). Component source inspection completed. Lorsain agenda urgency stripe is the first before/after CSS change; capture screenshots on next local web run.
