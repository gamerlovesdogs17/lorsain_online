# Phase 5B.1 — Requirements matrix (final release corrections)

Evidence through commit on `master` after provincial-assembly, stats recovery, and presentation corrections. **No automatic Render deploy. No production rewind.**

## Locked constraints

| Constraint | Status |
|---|---|
| Preserve production DB / Concept D / open registration / admin security / $25 ceiling | Preserved |
| Never rewind production; never auto-deploy | Ops pause uses authoritative freeze; deploy remains manual |

## Constitution (Art XII)

| Requirement | Status | Notes |
|---|---|---|
| Assembly ≥ 2/3 authorized membership | Implemented | `constitutional_override` |
| Ratification by ≥ 13 of 21 **Provincial Assemblies** | Implemented | Collective simulated tallies; not personal governor votes |
| Governor administers only | Implemented | Human governor may trigger recording; outcome is assembly simulation |
| Unique geographically eligible governors | Implemented | `ensureProvincialGovernors` dedupes; no `Governor P01` names |
| NPC Assembly ideology ballots | Implemented | No 285-yes fabrication |
| Selectable alternatives require live enforcement | Implemented | Dead order/rule keys disabled (e.g. court tenure, election mode) |
| Wired rule patches | Implemented | Presidential term limit, veto override fraction, assembly term years |
| Operative clause text + public record | Implemented | |

## Statistics (§14)

| Requirement | Status | Notes |
|---|---|---|
| Recover pending **before** next tick claim | Implemented | Worker gate + pending refuse |
| Unrecoverable errors block advancement | Implemented | Worker returns without clearing pending |
| Realistic presentation | Implemented | Human units, categories, chart-first UI |
| Derived vs modeled honesty | Documented | `STATISTICS_INDICATOR_REGISTRY.md` |
| ≥5 years chart QA via real simulation | Local QA script | `seed-stats-history-qa.mjs` (local only) |

## Pause / Assembly / Writing

| Requirement | Status |
|---|---|
| Competitive actions gated while paused | Implemented |
| Membership directory ~20 per page | Implemented |
| Writing gate catches internal unit ids | Extended |
| Mechanical writing check | Required gate |

## Verification

| Item | Status |
|---|---|
| Constitution integrity tests | `constitution.integrity.test.ts` |
| Pause / stats integrity tests | `pause-stats.integrity.test.ts` |
| Stats 30y multi-seed | `pnpm validate:stats-30y` |
| Screenshots | `docs/qa/phase5b1/` |
| Safe migration notes | `docs/RENDER_DEPLOYMENT.md` + final review note below |

## Deploy preparation (manual only)

1. Pause world with `node scripts/ops-pause-world.mjs` (deadline freeze; calendar preserved).
2. Apply pending Drizzle migrations (`statistic_observations` if not already).
3. Deploy web + worker from the approved SHA without enabling auto-deploy.
4. Confirm `AUTH_DEV_AUTO_VERIFY` unset in Render.
5. Resume world only after smoke checks.
6. Do not rewind calendar, wipe accounts, or raise plans above the $25 ceiling.

## Explicit non-goals this pass

- Auto-deploy / external invites
- Production cleanup / rewind
- Full human Provincial Assembly chamber gameplay (NPC collective simulation stands in)
- Referendum / interlock / unenforced institutional modes (remain disabled)
