# Phase 9 — Completion report (in progress)

**Branch:** `phase9/competitive-upgrade`  
**Current tip:** `c5fb02f`  
**AHD reference tip:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`  
**Production:** not deployed; Render not resumed; auto-deploy off  
**Branding:** Concept B retained

## Wave status (9A–9M)

| Wave | Theme | Status | Notes |
| --- | --- | --- | --- |
| 9A | Audit / inventory | **Done** | Living docs |
| 9B | Visual | **Partial** | Desk, influence, organising panel; fixture harness + desktop/mobile screenshots in `docs/phase9/visual-evidence/` |
| 9C | Engagement / agenda | **Partial** | Political desk + **organising actions** with standing metrics |
| 9D | NPC autonomy | **Implemented (tick)** | Per-tick claims + campaign/filing/presidential; monthly career remains |
| 9E | Relationships | **Partial** | Endorsements + **commitments** biasing legislative ballots |
| 9F | Political actions | **Partial** | Endorsement/commitment/ministerial AP costs |
| 9G | Campaigns | **Partial** | Costs, desk, NPC ticks, **geo/bloc targeting intensity** |
| 9H | Party / caucus | **Partial** | Leadership electoral priorities command + HQ panel; caucus substance still thin |
| 9I | Government / ministers | **Partial** | Governing agenda + **opposition counter-agenda/vote bias** + ministerial directives |
| 9J | News | **Partial** | Expanded event types (opposition, organizing, commitments); full significance composer TBD |
| 9K | Interest groups | **Scaffold** | Selective catalogue + alignment/endorse rules (`interest-groups.ts`); no org runtime yet |
| 9L | Headless | **Partial** | Injected clock + tick NPC pass on shared advance; long runs TBD |
| 9M | Multiplayer cert | **Not started** | |

## This stretch — functionally landed

| System | Evidence |
| --- | --- |
| Per-tick NPC pass | `runProcessingTickNpcPass` in `processing-advance` |
| Claim-before-act | `npc_decision_watermarks` + `evaluateDecisionSchedule` |
| Governing agenda | `computeGoverningAgenda` → `metadata.governingAgendaIssues` |
| NPC campaigns | Tick pass spends AP + `applyCampaignEffect` |
| Commitments | `political_commitments` + `/api/commands/request-commitment` |
| Ministerial directives | Catalogue → existing `issueMinisterialDirective` + policyLevers |
| Visual | Agenda desk, influence panel, organising panel, fixture preview + screenshots |
| Unelected organising | AP actions → `politician_political_standing` |
| Interest groups | Selective Terena catalogue (rules only) |

## Apply DB SQL (isolated)

`packages/db/src/sql/phase9_npc_watermarks_commitments.sql`

## Remaining (honest)

- Full legislature / cabinet page visual overhauls + dark-theme / more populated screenshots
- Opposition-sponsored alternative bills as tick actions
- Fundraising war-chest currency (still soft support bump)
- Interest-group runtime endorsements (catalogue only)
- Caucus substantive actions beyond platforms
- 12-month / election-cycle headless certification
- Full wall-clock → sim-clock migration audit

**Do not** merge to master, deploy, or begin Phase 10.
