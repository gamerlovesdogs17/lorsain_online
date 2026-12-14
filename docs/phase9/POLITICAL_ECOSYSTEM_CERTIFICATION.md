# Phase 9 — Political ecosystem certification

**Branch tip at write:** see git `phase9/competitive-upgrade`  
**Status:** Integration in progress — systems now consume each other's state; not fully certified.

## Intended chain

Political activity → recognition / standing → relationships & IG evaluations → endorsements & campaign resources → elections → institutional duties → policy & news → new opportunities.

## Consumer audit (recent mechanics)

| Mechanic | Authoritative state | Consumers (this stretch) | Persist? | NPC parity | Exploit guards |
| --- | --- | --- | --- | --- | --- |
| Political standing | `politician_political_standing` | Fundraising yield; NPC filing strength; endorsement score boost; IG threshold ease | Yes | Placement uses standing | Soft caps + AP costs |
| Organizing | Standing deltas via AP | Standing consumers above | Yes | NPC can organize via monthly/tick where wired | maxPerTick |
| Endorsements | `political_endorsements` | Campaign/dossier display; NPC accept path | Yes | Same evaluator | Cooldown / AP |
| Commitments | `political_commitments` | Legislative ballot bias | Yes | Ballots honor | Unique active pair |
| Campaign targeting | Action payload + intensity | `applyCampaignEffect` intensity | Log + electorate | Tick campaigns | Geo/home/bloc multipliers |
| Campaign funds | `campaign_resources` | Advertise spend; volunteer amplify | Yes | Tick actions yield/spend | Soft caps; no negative |
| Party priorities | `metadata.partyElectoralPriorities` | NPC filing bias | Yes | Leaders set; NPCs read | Leadership auth |
| Government agenda | `metadata.governingAgendaIssues` | Tick refresh; sponsorship preference | Yes | Ministers / bills | Autonomy gates |
| Opposition agenda | metadata + sponsorship | Tick opposition bill intro + vote bias | Yes | Yes | Active-bill cap |
| Ministerial directives | policy levers | Economy / indicators | Yes | NPC ministers | Portfolio + AP |
| Interest groups | `interest_group_endorsements` | Campaign intensity mul; agenda UI; audit/news | Yes | Tick autonomous endorse | One decision per group/politician |

## Still incomplete

- Full multiplayer shared-consequence scenario with browser evidence
- Long-horizon headless runs with competitive elections resolving seats
- Caucus actions beyond platforms
- Commitment fulfill/break lifecycle completeness across all contexts
- Major page visual overhauls beyond desks/panels

## Standing uses (deliberately not universal)

| Metric | Primary uses |
| --- | --- |
| Public recognition | Fundraising effectiveness; placement recognition input |
| Constituency familiarity | Composite recognition; local organising |
| Party influence | Fundraising assist; composite recognition |

No single “political power” score gates all systems.
