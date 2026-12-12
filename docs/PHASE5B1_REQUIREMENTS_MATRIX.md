# Phase 5B.1 — Requirements matrix (post integrity review)

Evidence through constitutional / stats / pause / assembly integrity corrections. **No Render deploy. No production rewind.**

## Locked constraints

| Constraint | Status |
|---|---|
| Preserve production DB / Concept D / open registration / admin security / $25 ceiling | Preserved |
| Never rewind production; never auto-deploy | Ops pause uses authoritative freeze; rewind still gated |

## Constitution (Art XII)

| Requirement | Status | Notes |
|---|---|---|
| Assembly ≥ 2/3 authorized membership (280/420) | Implemented | `constitutional_override` |
| Ratification by ≥ 13 of 21 Provincial Assemblies | Implemented | Always under founding process; tested |
| Provincial consent only by sitting governor | Implemented | Unauthorized players rejected |
| One authoritative consent per province + history | Implemented | `provincialVotes` append-only |
| NPC provincial decisions (ideology) | Implemented | `processNpcProvincialRatifications` |
| No fabricated 285-yes Assembly ballots | Implemented | Fabrication path removed; ideology ballots only |
| NPC Assembly votes ideology-aware | Implemented | `applyNpcInstitutionalBallots` purpose branch |
| Full original amendment catalogue | Implemented | 21 subjects from `constitutionChanges.ts` |
| Unavailable alternatives disabled with reason | Implemented | Referendum/interlock/unenforced effects |
| Clause ids validated vs canon Constitution | Implemented | `clauseValid` against document.articles |
| Operative clause text + public prior-text record | Implemented | `clauseTexts` + `constitutionalClauseRecord` |
| Enforce patches / rules on ratification | Implemented | order + rule patches + metrics |
| Do not invent Art XII contradictions | Implemented | Founding process remains 2/3+13 until amended |

## Statistics (§14)

| Requirement | Status | Notes |
|---|---|---|
| National/provincial/sector economy foundation | Implemented | |
| Realistic units (GDP, unemployment %, inflation %, debt, crime, …) | Implemented | Derived from baselines + indexes |
| Recoverable exactly-once monthly processing | Implemented | pending ledger + row lock; tested |
| Concurrent metadata protection | Implemented | `FOR UPDATE` on stats/pause/tick/metadata helpers |
| Historical charts + province picker | Implemented | `/statistics` prefers realistic series |

## Pause

| Requirement | Status | Notes |
|---|---|---|
| Allow registration, character creation, communication, browsing, admin | Documented + gated | |
| Block competitive political actions | Implemented | introduce, ballot, whip, cabinet, candidacy, court, constitution, presidential review |
| Full deadline freeze (admin = ops) | Implemented | `pauseWorldAuthoritative` |
| Worker cannot overwrite pause with stale meta | Implemented | Tick claim re-reads under lock |
| Inactivity excludes paused time | Implemented | `cumulativePausedMs` + in-progress pause |

## Assembly UI

| Requirement | Status | Notes |
|---|---|---|
| Chamber + leadership side by side; full-width directory | Implemented | |
| Paginated members; party + district filters | Implemented | |
| District labels not raw C-codes | Implemented | `District N · Province` |
| Bill titles above short codes | Implemented | |
| Hide placeholder NPC bills from chamber snapshot | Implemented | |

## Writing

| Requirement | Status | Notes |
|---|---|---|
| Mechanical `pnpm check:writing` | Pass | 265 files |
| Manual review of player-facing surfaces | Partial | Constitution/API pause errors plain language; assembly filter label cleaned; catalogue em dashes removed. Stakeholder spot-check still advised on live notifications/news. |

## Verification

| Item | Status |
|---|---|
| Constitution integrity tests | `constitution.integrity.test.ts` (6 passing) |
| Pause / stats integrity tests | `pause-stats.integrity.test.ts` (5 passing) |
| Stats 30y multi-seed | `pnpm validate:stats-30y` OK |
| Screenshots | `docs/qa/phase5b1/` via `pnpm qa:hemicycle` |

## Explicit non-goals this pass

- Auto-deploy / external beta invites
- Production cleanup / rewind
- Full referendum / entrenchment interlock gameplay (alternatives disabled until enforced)
