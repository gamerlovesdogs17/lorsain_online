# Pre-launch legacy parity (Phase 5C)

Authoritative original source: `lorsain_project_package/Lorsain project` (mirrors https://github.com/gamerlovesdogs17/Lorsain-project).  
Multiplayer target: this repository. Adapt systems for server authority; do not port single-player architecture.

Status legend for verification: **PASS** (gameplay + tests), **IN_PROGRESS**, **DEFERRED** (explicit §16), **ABANDONED** (not deferred).

Population foundation: geography **72,000,000** is canonical; statistics rebased to match (Wave D).

---

## 1. Canonical content packs

| Field | Detail |
|---|---|
| Original | `data/world_*.json`, `data/terena_*.json` content packs |
| Current | Core geography/parties/constitution/economy present; history, issues, blocs, pollsters, orgs, world packs absent before 5C |
| Required | Import listed packs as content modules with typed loaders |
| Reused | Original JSON as-is where schema fits; constitution conflicts prefer online constitutional order |
| Adaptations | Reference-only for world/orgs (no full foreign/org gameplay); historical candidates not spawned into live roster |
| Deferred | Full foreign affairs, interest-org gameplay |
| Verification | PASS — loaders, exports, `content-packs.test.ts` |

## 2. Political history

| Field | Detail |
|---|---|
| Original | Administrations, timelines, historical candidates, institutions |
| Current | Audit-log developments feed only |
| Required | Browsable history: administrations, elections, constitution events, politicians, institutions |
| Reused | `terena_presidential_administrations.json`, timelines, historical candidates, world institutions |
| Adaptations | Historical vs current officeholders distinguished; Concept D `/history` |
| Deferred | Playable historical scenarios |
| Verification | PASS — `/history` |

## 3. Geography

| Field | Detail |
|---|---|
| Original | `terena_geography.json`, `terena_cities.json`, world countries |
| Current | Geography + geographic-names registry (provinces/constituencies/cities) |
| Required | Complete naming for cities, rivers, routes, countries; never lead with raw IDs |
| Reused | Existing geography JSON + imported cities/world names |
| Adaptations | Central registry helpers + completeness tests |
| Deferred | Municipal gameplay |
| Verification | PASS — completeness tests |

## 4. Policy issues and public opinion

| Field | Detail |
|---|---|
| Original | 16 `ISS_*` issues in `terena_issues.json` |
| Current | Soft heuristics only (`partyPlatformIssueIds`) |
| Required | Catalogue, salience dynamics, player positions, party platforms |
| Reused | Issue IDs and low/high poles unchanged |
| Adaptations | Multiplayer metadata (descriptions, law/stat links); salience from stats/legislation/campaigns |
| Deferred | Issue tree expansion beyond canonical 16 |
| Verification | PASS — `/issues`, platforms, salience service |

## 5. Voter blocs and elections

| Field | Detail |
|---|---|
| Original | `terena_voter_blocs_2028.json` + election preference math |
| Current | Flat hidden support vector per election |
| Required | Bloc-weighted preferences feeding STV/RCV; calibration |
| Reused | Bloc pack + original preference concepts |
| Adaptations | Server-side electorate state; counting algorithms unchanged |
| Deferred | Municipal electorates |
| Verification | PASS — bloc support on filing + calibration test |

## 6. Pollsters

| Field | Detail |
|---|---|
| Original | `terena_pollsters.json` + house-effect polling |
| Current | On-demand noisy `publicPoll` per election refresh risk |
| Required | Persisted polls, schedule, averages, Elections polling desk |
| Reused | Pollster catalogue |
| Adaptations | Worker-scheduled generation; never exact hidden electorate |
| Deferred | — |
| Verification | PASS — `/elections/polling`, monthly publish |

## 7. Party politics (platforms, factions, nominations, endorsements)

| Field | Detail |
|---|---|
| Original | `parties/`, `caucus/`, `partyOrg/`, nomination rules |
| Current | Seeded factions, partial leadership, soft nominate |
| Required | Platforms, faction membership/influence, rule-enforced noms, endorsements, unelected loop |
| Reused | `terena_nomination_rules.json`, party rules metadata, canon factions |
| Adaptations | Postgres authority; no splits/rebellion/faction funds |
| Deferred | Party splits, formal rebellion, faction treasuries |
| Verification | PASS for platforms/factions/endorsements; nomination contests use rule metadata (full selectorate contests remain deepen-able) |

## 8. Campaigns

| Field | Detail |
|---|---|
| Original | `packages/sim/src/campaigns/` |
| Current | canvass / rally / advertise MVP |
| Required | Differentiated targets, issue campaigning, GOTV-style, endorsement seek; bounded AP |
| Reused | Effect magnitudes concepts from sim-core campaign types |
| Adaptations | No debates/situation packages |
| Deferred | Debates, campaign situations |
| Verification | PASS — expanded action set |

## 9. NPC agents

| Field | Detail |
|---|---|
| Original | `packages/sim/src/agents/` |
| Current | Thin reactive NPC (bills, executive, ballots) |
| Required | Beliefs, goals, relationships, memories, decision integration |
| Reused | Profile/belief/goal/relationship/memory designs |
| Adaptations | Compact Postgres; monthly/contest batch; never LLM; reserve excluded |
| Deferred | LLM narrative moments |
| Verification | PASS — monthly pass with endorsements/goals; deepen legislative wiring post-launch as needed |

## 10. Media / political developments

| Field | Detail |
|---|---|
| Original | Procedural media outlets and article generation |
| Current | Factual audit-log feed + player statements |
| Required | Factual developments only; improved statements |
| Reused | Event classification ideas only |
| Adaptations | **Procedural media ABANDONED** (not deferred) |
| Deferred | Human-run newspapers (post-launch consideration only) |
| Verification | PASS (factual); ABANDONED (procedural) |

## 11. Statistics

| Field | Detail |
|---|---|
| Original | Economy scenario + geography populations |
| Current | Indexes + derived series; 48.2M vs geography 72M mismatch; scenario_history auto-delete |
| Required | 72M foundation; permanent labeled history; chart completion |
| Reused | Economy runtime; geography populations |
| Adaptations | Provenance sources; marks currency |
| Deferred | Local stats depth, advanced crises |
| Verification | PASS — 72M baseline, permanent history, chart axes/ranges |

## 12. Administration and world timing

| Field | Detail |
|---|---|
| Original | N/A (single-player) |
| Current | Admin panel, pause/resume, registration modes, awaiting_launch |
| Required | Owner bootstrap, heartbeat, accurate status, cleanup preview-only |
| Reused | Existing online admin services |
| Adaptations | Heartbeat; status labels |
| Deferred | — |
| Verification | PASS — worker heartbeat + unverified when stale |

---

## Explicitly deferred (Phase 5C §16)

Foreign affairs sim, war powers, Provincial Assemblies gameplay, municipal elections, Court adjudication, advanced budget planning, interest-org gameplay, debates/situations, deep scandals, party splits/rebellion/faction funds, advanced referendums, economic crises, procedural NPC portraits, Senate.

## Abandoned

Procedural news generation, automated outlet narratives, fabricated interviews/press conferences, generic news filler.
