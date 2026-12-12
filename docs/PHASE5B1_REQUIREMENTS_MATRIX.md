# Phase 5B.1 — Requirements matrix (honest)

Evidence as of commits through Slice 6 on `master`. **No Render deploy. No production rewind.** Stakeholder review gate.

## Locked constraints

| Constraint | Status |
|---|---|
| Preserve production DB / Concept D / open registration / admin security / $25 ceiling | Preserved (no deploy this pass) |
| Never rewind production; never auto-deploy | Ops scripts: pause-only default; rewind gated `ALLOW_WORLD_REWIND=YES` |
| Push after each vertical slice | Done: ops → timing → NPC → stats → legis/constitution → QA/matrix |

## Slice status

| Slice | Status | Evidence |
|---|---|---|
| 1 Safe ops pause/cleanup | Done | `scripts/ops-pause-world.mjs`; gated rewind; `npc-bill-cleanup.ts`; commit `23f5cf0` |
| 2 World timing freeze | Done | `deadline-freeze.ts`; worker 24h cadence; `docs/PAUSE_MUTATION_RULES.md`; commit `f8e2682` |
| 3 Policy NPC legislation | Done | `npc-introduce.ts` + integrity; commit `e4bae5c` |
| 4 Economy / statistics | Done | `@lorsain/sim-core` economy; tick-unique observations; charts; `pnpm validate:stats-30y` (3×360); commit `8068e42` |
| 5 Laws / constitution gameplay | Done | `operative-law.ts`; `/laws` operative; constitutional propose/vote/ratify; commit `acef91f` |
| 6 Writing + visual QA + matrix | Done | Expanded `check:writing`; `pnpm qa:hemicycle` → `docs/qa/phase5b1/`; this matrix |

## Requirement-by-requirement

### Timing & pause

| Requirement | Status | Notes |
|---|---|---|
| Pause freezes deadlines (tick, elections, legislative, institutional) | Implemented | Snapshot remaining ms; restore on resume |
| 24h cadence after official start | Implemented | Never snap to midnight UTC |
| Worker idle while paused | Implemented | No catch-up / NPC / inactivity |
| Players may act while paused | Implemented | Documented allowlist |

### Legislature

| Requirement | Status | Notes |
|---|---|---|
| Catalogue drafting + constitutionality | Implemented | Introduce + amend |
| Enactment updates operative options | Implemented | `currentProvisionOptions` + history |
| `/laws` shows operative stack | Implemented | |
| Amendment replace-by-provisionId | Implemented | |
| NPC policy-driven bills | Implemented | Ideology/salience/feasibility; caps |
| Economy effects from enacted catalogue | Implemented | `pendingEconomyPolicy` → monthly step |

### Constitution

| Requirement | Status | Notes |
|---|---|---|
| Full text browser | Implemented | |
| Propose curated amendment | Implemented | Assembly supermajority institutional vote |
| Provincial ratification when required | Implemented | Majority of provinces |
| Apply order patches | Adapted | Curated subjects with patches; full `.orig` set deferred |
| Referenda / full original subject set | Deferred | Listed in parity doc |

### Statistics (§14)

| Requirement | Status | Notes |
|---|---|---|
| Real economy monthly engine | Implemented | National + 21 provinces + 6 sectors |
| Deterministic RNG | Implemented | `worldId:tickIndex` |
| Tick-integrity observation writes | Implemented | Unique includes `tick_index`; transactional |
| Derived service outcomes | Implemented | Healthcare/education/safety/etc. |
| Historical charts + province picker | Implemented | `/statistics` |
| Constituency/municipal rows | Unavailable | Marked in registry |
| 30y multi-seed validation | Pass | `pnpm validate:stats-30y` |

### Writing / visual

| Requirement | Status | Notes |
|---|---|---|
| Writing gate covers API/worker/db/player strings + placeholders | Implemented | `pnpm check:writing` |
| Hemicycle screenshots | Captured | `docs/qa/phase5b1/` (Speaker dais present; center-seat label selector may differ) |

## Explicit non-goals (this pass)

- Auto-deploy / inviting external beta players
- Claiming full original single-player parity where marked deferred/unavailable
- Running rewind or destructive cleanup against production

## Stakeholder stop

Ready for review. Do not deploy until approved.
