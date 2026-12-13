# Phase 9 — Migration plan

## Principles

- Additive migrations preferred.
- Preserve accounts, politicians, portraits, offices, elections, ideology, econ runtime, bookmarks, roles.
- No production migrate during Phase 9 development.
- Test against representative Phase 8 QA DBs before any future deploy.

## Planned (not yet authored)

| Migration | Purpose |
| --- | --- |
| TBD influence/relationships | Persistent political relationships |
| TBD NPC autonomy settings | World/admin config for autonomy categories |
| TBD career metrics | Purpose-bound progression fields |

Rollback: restore from QA snapshot; keep Phase 8 branch tip recoverable via `master` / tagged RC commits.
