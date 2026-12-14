# Final portrait atlas (Phase 10)

## Decision

Independent review preferred **Notionists (8.0/10)** over Lorelei (5.5). Development-branch atlas switched to Notionists for the priority ~50 NPC set.

## Licensing

| Item | Value |
| --- | --- |
| Style | DiceBear Notionists |
| Creator | Zoish |
| Style license | **CC0 1.0** |
| Source | https://heyzoish.gumroad.com/l/notionists |
| Generator | `@dicebear/core` + `@dicebear/collection@9.2.2` (MIT) |
| Not used | AI photographic portraits; real-world likenesses |

## Configuration

- Deterministic seed: `lorsain-terena-{canonSeedId}-{name}` (unchanged vs Lorelei → stable identity key)
- Backgrounds: muted slate/cream/gray (`e8eef4`, `f4efe6`, …)
- `gestureProbability: 0`, low glasses, moderate beard variation, `bodyIconProbability: 0`

## Recoverability

Previous Lorelei assets archived at `docs/phase10/portrait-atlas-lorelei-backup/`.

## Import

```bash
node scripts/gen-npc-portrait-atlas.mjs
# optional broader coverage:
node scripts/gen-npc-portrait-atlas.mjs --expand
DATABASE_URL=... PORTRAIT_STORAGE_ROOT=... node scripts/seed-npc-portrait-atlas.mjs
```

Idempotent by `canonSeedId`. Never overwrites human-uploaded portraits.

## Production restriction

Isolated development atlas only. **Not** authorization to replace production portrait assets or deploy to Render.
