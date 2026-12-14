# Phase 9 — Release candidate checklist

**Branch tip:** see `git log -1` on `phase9/competitive-upgrade`  
**Standard:** Stakeholder-playable isolated RC — not production deploy.

## Classification key

| Tag | Meaning |
| --- | --- |
| **Certified** | Implemented + verified with evidence |
| **Verified** | Implemented + functional checks; limited evidence |
| **Limited** | Works with documented gaps |
| **Deferred** | Intentionally not blocking RC |
| **Open** | Still required before calling Phase 9 complete |

## Systems

| Area | Status | Notes |
| --- | --- | --- |
| Political standing consumers | Verified | Fundraising, placement, endorsements, IG thresholds, campaign recognition |
| Campaign funds/volunteers | Verified | Human + NPC accounting; ledger UI |
| Differentiated campaign effects | Verified | Support / salience / recognition profiles |
| Geographic targeting | Limited | Intensity + constituency-scoped Assembly electorates; presidential regional depth thin |
| Interest-group endorsements | Verified | Tick + player API + intensity |
| IG legislative positions | Limited | Helpers exist; full bill-hook UI deferred |
| Commitments lifecycle | Verified | Accept/refuse; fulfill/break on NPC legislative ballots; withdraw |
| Government / opposition agendas | Verified | Tick sponsorship + vote bias |
| Ministerial directives | Limited | Catalogue → policy levers; portfolio depth uneven |
| Caucus substance | Open | Platforms exist; coordination actions thin |
| Shared election lifecycle | Certified | 3/3 fixture races resolved under sim clock |
| Election seat/office consequences | Verified | Script `verify-election-consequences.ts` |
| Headless long-horizon national cycles | Open | By-election fixtures certified; full NAGE cycle TBD |
| Multiplayer shared-world | Open | Release blocker for full Phase 9 close |
| Migration 0022 | Verified | Applied on isolated sim DB; Phase 8 dump upgrade TBD |
| Visual: Assembly floor | Verified | Floor + hemicycle composition |
| Visual: Party HQ / Cabinet / News | Limited / Open | Priorities panel exists; full HQ overhaul incomplete |
| Stakeholder guide | Verified | `STAKEHOLDER_TESTING_GUIDE.md` |

## Gate for stakeholder RC (local)

- [x] Isolated DB migrates with drizzle journal including 0022
- [x] Competitive elections can resolve under injected clock
- [x] Campaign funds raise/spend with ledger
- [x] Agenda exposes organizing + IG
- [ ] Multiplayer two-account campaign/legislative smoke
- [ ] Populated visual evidence pack (desktop+mobile, light+dark)
- [ ] 12-month headless balance artifact

## Production

Still **blocked**: no master merge, no Render resume, no invitations.
