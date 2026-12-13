# Phase 9 — Visual porting register

**AHD revision:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`  
**License:** PolyForm Noncommercial 1.0.0 — Required Notice: Copyright Lakeside Games (https://lakesidegames.net)  
**Brand constraint:** Preserve Lorsain Concept B mark and navy/steel/gold tokens. Restyle AHD ports; do not import AHD theme wholesale.

## Implemented this stretch

| Source (AHD) | Port | Lorsain target | Status | Evidence |
| --- | --- | --- | --- | --- |
| `DueSoonBody.tsx` | Urgency stripe | `AgendaDueItem.tsx` | Landed | Agenda + harness |
| `OfficeDashboardBody.tsx` + Meter | Political desk | `PoliticalDesk.tsx` | Landed | `/dev/ahd-previews` |
| `InfluencePanelShared` / queue | Influence asks | `PoliticalInteractionPanel.tsx` + harness queue | Landed | Dossier + harness |
| Influence / political-ops action lists | Organising desk | `OrganizingPanel.tsx` | Landed | Agenda + harness |
| Campaign desk patterns | Campaign resources UI | `CampaignPanel.tsx` | Partial | Prior milestone |
| Party hub / legislature / cabinet | Full page overhauls | TBD (parallel workstream) | In progress | — |

## Screenshot evidence

| File | View | Notes |
| --- | --- | --- |
| `docs/phase9/visual-evidence/ahd-previews-desktop-light.png` | Desktop light | Fixture harness: desk + due soon + influence |
| `docs/phase9/visual-evidence/ahd-previews-mobile-light.png` | Mobile (~390) light | Same harness |

Fixture page: `/dev/ahd-previews` (labelled FIXTURE PREVIEW — not live world data).

## Priority queue (remaining)

| # | AHD source | Lorsain target | Status |
| --- | --- | --- | --- |
| 5 | `party-hub/*` | Party HQ pages | Pending substantial port |
| 6 | `legislature/*`, `bills/*` | Assembly bill / floor | Pending |
| 7 | `cabinet/*` | Executive / ministry desk | Pending |
| 8 | `news/*` | News presentation | Pending |
| 9 | Charts / maps | Election readability | Optional |
| 10 | Character dossiers | Profile identity | Partial via influence panel |

## Rejected / deferred as wholesale import

- AHD dark-default shell / purple accents — conflicts with Concept B
- US-specific redistricting / Senate class diagrams — wrong institutions
- Full SideTray widget editor — port individual bodies first
