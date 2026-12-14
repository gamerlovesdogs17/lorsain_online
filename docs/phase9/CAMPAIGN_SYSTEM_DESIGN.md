# Phase 9G — Campaign system design

**Status:** **Partial — implemented.** Differentiated AP costs, desk UI, NPC tick campaigns, geo/bloc targeting, **funds/volunteers with advertise spend and outreach boosts**.  
**AHD revision:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`

## AHD subsystems investigated

| Path | Notes |
| --- | --- |
| `src/lib/campaigns/` | Core campaign state |
| `src/lib/campaignManager/` | Organisation / desk |
| `src/lib/campaignTargeting/` | Geographic / demographic targeting |
| `src/lib/canvassing/` | Ground game |
| `src/lib/actions/campaignActionPrices.ts` | Differentiated action costs |
| Related UI under `src/components/campaign/` | Player-facing desk |

## Design principles for Terena

1. **Reuse Lorsain monthly action allowances** — do not import AHD daily AP cadence.
2. **Effects must hit electorate state** (`sim-core` electorate / voter-blocs) — no decorative campaign stats.
3. **STV multi-member + presidential RCV** — targeting must not assume US FPTP single seats.
4. **No hidden electoral truth** for NPC or player UIs beyond published polls.
5. **Party nomination rules** remain authoritative for who may file.

## Intended action set (first implementation wave)

| Action | Cost (actions) | Effect surface | Notes |
| --- | --- | --- | --- |
| Constituency outreach | 1 | Local bloc support nudge | Cap diminishing returns |
| Rally | 1–2 | Short burst + recognition | Constituency-scoped |
| Fundraising | 1 | Campaign war chest | Soft cap |
| Advertising | 1–2 | Broader persuasion | Expensive |
| Messaging / issue advocacy | 1 | Issue-climate lean | Uses set ISS_* |
| Volunteer recruitment | 1 | Multiplier on later outreach | Organisational |
| Seek endorsement | 1 | Existing endorsement service | Already gated |
| Mobilisation | 1 | Turnout-leaning blocs | Late campaign |

## Targeting (landed)

`packages/sim-core/src/campaign-targeting.ts` — `home` / `regional` / `broad` scopes plus optional bloc archetype focus when present in `getVoterBlocsForConstituency`. Intensity multiplies `applyCampaignEffect`. Invalid invented blocs are penalised. Campaign desk exposes scope + bloc selectors.

## Verification plan

Isolated headless seeds comparing:

- resource-rich vs resource-poor campaigns
- targeted vs untargeted outreach
- endorsement presence
- NPC vs human candidacy competence

## Porting classification

| Element | Classification |
| --- | --- |
| Action pricing concept | Conceptual inspiration from AHD prices |
| Targeting geography | Substantial adaptation |
| Canvassing loops | Deferred |
| Campaign desk UI | Adapted (CampaignPanel desk) |
| Differentiated AP costs | Implemented (`campaign-action-costs.ts`) |

## Landed

- Differentiated AP costs (1–2) wired into `runCampaignAction`
- Campaign desk UI with costs, funds/volunteers, geo/bloc targeting
- `campaign_resources` + standing-scaled fundraising yield
- NPC tick pass updates war chest and applies resource intensity
- IG endorsement intensity multiplier
- **Effect profiles** (`campaign-effects.ts`): fundraise≈funds, advertise≈recognition+reach, canvass≈local support+familiarity, rally≈salience, issue_position≈salience-gated support
- **Campaign ledger** from authoritative action log

## Outstanding

Multi-seed strategy balance across full national cycles; deeper presidential regional targeting; turnout model beyond salience.
