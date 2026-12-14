# Phase 9 — Completion report (in progress)

**Branch:** `phase9/competitive-upgrade`  
**Tip at this write:** use `git log -1` on the branch (ecosystem integration stretch)  
**AHD reference tip:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`  
**Production:** not deployed; Render not resumed; auto-deploy off  
**Branding:** Concept B retained

## Wave status (9A–9M)

| Wave | Theme | Status | Notes |
| --- | --- | --- | --- |
| 9A | Audit / inventory | **Done** | Living docs |
| 9B | Visual | **Partial** | Desks / panels; major page compositions still outstanding |
| 9C | Engagement / agenda | **Partial** | Political desk + organising + interest-group panel |
| 9D | NPC autonomy | **Implemented (tick)** | Per-tick claims + campaigns/filing/gov/opp/ministers/IG |
| 9E | Relationships | **Partial** | Endorsements + commitments; standing feeds NPC endorse score |
| 9F | Political actions | **Partial** | AP costs across organise / endorse / IG / ministerial |
| 9G | Campaigns | **Partial** | Funds + volunteers authoritative; NPC tick updates war chest |
| 9H | Party / caucus | **Partial** | Electoral priorities bias filings; caucus substance thin |
| 9I | Government / ministers | **Partial** | Agenda refresh + opposition sponsorship + directives |
| 9J | News | **Partial** | Significance ranking + expanded events |
| 9K | Interest groups | **Runtime** | Endorsements table + tick + player API + campaign intensity |
| 9L | Headless | **Partial** | Competitive fixtures + months evidenced; **election resolve via shared lifecycle pass** |
| 9M | Multiplayer cert | **Not started** | |

## Ecosystem consumers (this stretch)

| Producer | Consumers |
| --- | --- |
| Political standing | Fundraising yield, NPC placement strength, endorsement score, IG threshold |
| Campaign resources | Advertise spend, volunteer amplify (human + NPC tick) |
| Interest-group endorsements | Campaign intensity multiplier; agenda UI |
| Party electoral priorities | NPC filing bias |
| Governing / opposition agendas | Tick sponsorship + vote bias |
| Simulation clock | Elections, legislature, NPC filing, leadership cooldown settle |

## Formal migration

`packages/db/drizzle/0022_phase9_political_ecosystem.sql` — watermarks, commitments, standing, campaign_resources, interest_group_endorsements (idempotent). Applied successfully on isolated `lorsain_phase9_sim`.

Manual SQL under `packages/db/src/sql/` remains for reference only.

## Headless evidence (isolated)

See `docs/phase9/sim-runs/ecosystem2-evidence.json`:

- 3 competitive campaign elections, 10 candidacies
- Campaign actions across fundraise / advertise / canvass / rally / etc.
- `campaign_resources` rows with funds + volunteers after NPC tick wiring
- 3 interest-group endorsements
- 9 introduced bills (gov/opp activity)
- Tick schedule showing campaign, government, opposition, ministerial counts
- `election-resolve-evidence.json` — 3 competitive races resolved under injected clock

## Remaining (honest)

- Full multiplayer human×human certification
- Major Assembly / Cabinet / Party HQ page visual overhauls + dark/mobile populated shots
- Caucus substantive actions
- Commitment fulfill/break across all contexts
- 12-month / presidential-cycle balance pack

**Do not** merge to master, deploy, or begin Phase 10.
