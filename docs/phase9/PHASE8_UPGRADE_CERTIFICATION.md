# Phase 8 → Phase 9 upgrade certification

**Status:** Formal migration ready; representative Phase 8 dump upgrade **not executed in this closure pass** (no certified Phase 8 snapshot attached to the agent environment). Fresh-init path verified via drizzle migrate on isolated sim DB.

## Formal migration

| Item | Result |
| --- | --- |
| `0022_phase9_political_ecosystem` | Authored, journaled, applied on `lorsain_phase9_sim` |
| Idempotent with prior manual SQL | Yes |
| Fresh migrate on empty DB | Supported via `pnpm --filter @lorsain/db migrate` |

## Commands (isolated only)

```bash
export DATABASE_URL=postgres://…/isolated_db
pnpm --filter @lorsain/db migrate
# empty DB only:
pnpm --filter @lorsain/db prod:init
```

## Phase 8 dump checklist (when snapshot available)

1. Restore Phase 8 dump to a new localhost database.
2. Record sample account / politician / office / bookmark IDs.
3. Run migrate through 0022 (+ any later Phase 9 migrations).
4. Confirm rows preserved; boot web; perform organizing + campaign smoke.
5. Attach results here.

## Production

Do **not** apply to Render / production without explicit approval. Take a backup first when that day comes.
