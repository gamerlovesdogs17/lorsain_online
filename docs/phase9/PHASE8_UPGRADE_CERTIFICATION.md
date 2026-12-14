# Phase 8 → Phase 9 upgrade certification

**Status:** Partial — formal migration authored; Phase 8 dump upgrade not yet executed in this stretch.

## Migration

| Item | Status |
| --- | --- |
| `0022_phase9_political_ecosystem` | Authored + journaled |
| Applied on `lorsain_phase9_sim` | Yes |
| Idempotent with prior manual SQL | Yes (`IF NOT EXISTS`) |

## Required preservation checklist (when running against a Phase 8 dump)

- [ ] Accounts + roles
- [ ] Politicians + portraits
- [ ] Ideology / policy positions
- [ ] Party & caucus memberships
- [ ] Offices / assembly seats
- [ ] Elections / candidacies
- [ ] Bills / votes
- [ ] Bookmarks
- [ ] Economic runtime + historical statistics
- [ ] World timing metadata

## Fresh init

- [ ] Empty DB → migrate → `prod:init` → web boots

## Production

Do **not** apply to Render / production until explicit approval.
