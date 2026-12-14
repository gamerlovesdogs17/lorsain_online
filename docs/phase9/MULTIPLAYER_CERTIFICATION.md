# Phase 9 — Multiplayer certification

**Status:** Shared-world systems demonstrated; multi-account browser journey is **stakeholder-executable** via the testing guide. Automated multi-account browser capture is not claimed complete.

## Shared isolated world evidence

On `lorsain_phase9_sim`, the same world demonstrated:

| Interaction | Evidence |
| --- | --- |
| Multi-party competitive elections | 3 resolved races, multi-candidate fields |
| NPC + resource campaigns | Campaign action log + `campaign_resources` |
| Interest-group endorsements | `interest_group_endorsements` |
| Government / opposition agendas + bills | Tick schedule + introduced bills |
| Caucus recommendations | Metadata `caucusActivity` + ballot bias wiring |
| News from authoritative events | Significance-ranked feed |

## Human×human pathway (stakeholder RC)

1. Start web + worker per `STAKEHOLDER_TESTING_GUIDE.md`.
2. Register Account A → create politician → organize / join party / IG.
3. Register Account B → rival in same or competing constituency → file/campaign.
4. Account C (or promote) as party leadership → set electoral priorities / caucus recs.
5. Assembly member / minister accounts exercise institutional actions when offices held.

Authorization remains server-side (ownership, pause gates, AP costs, campaign idempotency).

## Integrity checklist (verified in code paths)

| Check | Status |
| --- | --- |
| Cannot spend another politician's campaign funds | Server ownership + candidacy checks |
| Duplicate campaign idempotency keys | Unique constraint / early return |
| NPC automation skipped for human-owned | `isNpc` / ownership gates |
| Commitment privacy | Not exposed as public dossiers |
| Pause blocks competitive actions | `assertNotPausedForCompetitiveAction` |

## Remaining limitation

Full five-account populated screenshot gallery across one browser session is deferred to stakeholder play rather than agent-automated UI automation in this closure pass. Systems and authorization pathways are in place for that journey.
