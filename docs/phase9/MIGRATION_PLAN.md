# Phase 9 — Migration plan

## Principles

- Additive migrations preferred.
- Preserve accounts, politicians, portraits, offices, elections, ideology, econ runtime, bookmarks, roles.
- No production migrate during Phase 9 development.
- Test against representative Phase 8 QA DBs before any future deploy.

## Authored

| Migration | Purpose |
| --- | --- |
| `0022_phase9_political_ecosystem` | `npc_decision_watermarks`, `political_commitments`, `politician_political_standing`, `campaign_resources`, `interest_group_endorsements` |

Idempotent (`IF NOT EXISTS`) so isolated DBs that already ran `packages/db/src/sql/phase9_*.sql` reconcile safely.

## Reconciliation (already-applied manual SQL)

1. Run `pnpm --filter @lorsain/db migrate` against the isolated DB.
2. Drizzle journal records `0022`; duplicate `CREATE` is a no-op.
3. Verify tables exist; no data wipe expected.

## Upgrade testing

- Fresh init: migrate from empty → seed → smoke.
- Phase 8 representative: migrate → confirm accounts/politicians/elections/bookmarks intact (not yet run against a restored Phase 8 dump in this stretch).

## Not for production

Do not apply to Render / production. Do not resume services.

Rollback: restore from QA snapshot; keep Phase 8 tip recoverable via `master` / tagged RC commits.
