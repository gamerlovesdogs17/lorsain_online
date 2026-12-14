# Phase 9 — Completion report (release-candidate track)

**Branch:** `phase9/competitive-upgrade`  
**Tip:** use `git log -1` (RC stretch after `291d20b`)  
**AHD reference:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`  
**Production:** not deployed; Render not resumed  
**Branding:** Concept B retained

## This stretch (RC prep)

| Item | Evidence |
| --- | --- |
| Differentiated campaign effects | `campaign-effects.ts` + `applyCampaignEffectDetailed` (support / salience / recognition) |
| Campaign ledger UI | `CampaignLedger` on campaign desk from `campaign_action_log` |
| Commitment fulfill/break | `settleLegislativeCommitmentsForBallot` after NPC ballots; withdraw helper |
| Election consequences | 3/3 winners → seat + office_holder (`election-consequences-evidence.json`) |
| RC docs | `RELEASE_CANDIDATE_CHECKLIST.md`, `STAKEHOLDER_TESTING_GUIDE.md`, `PHASE8_UPGRADE_CERTIFICATION.md` |

## Honest status

| Area | Tag |
| --- | --- |
| Standing → campaigns / placement / IG | Verified |
| Campaign finances + ledger | Verified |
| Campaign strategy differentiation | Verified (unit); multi-seed balance Open |
| Shared election lifecycle + consequences | Certified (fixture races) |
| Commitments lifecycle | Verified (NPC legislative path) |
| Interest groups | Verified endorsements; legislative UI Limited |
| Caucus substance | Open |
| Long national electoral cycles | Open |
| Multiplayer shared-world | Open (blocker for full close) |
| Visual transformation | Partial (Assembly floor; Party/Cabinet/News remain) |
| Phase 8 dump upgrade | Documented; not yet executed |

## Stakeholder path

See `docs/phase9/STAKEHOLDER_TESTING_GUIDE.md`.

**Do not** merge to master, deploy, or begin Phase 10 without approval.
