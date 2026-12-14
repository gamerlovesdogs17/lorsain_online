# Portrait atlas register (Phase 10)

## Decision

**Development-branch atlas:** [DiceBear Notionists](https://www.dicebear.com/styles/notionists/) by Zoish under **CC0 1.0** (independent review preference 8.0/10). DiceBear software MIT (`@dicebear/collection@9.2.2`).

Deterministic seeds produce original fictional faces — **not** AI-generated photographs and **not** likenesses of real contemporary politicians.

Prior Lorelei atlas archived at `docs/phase10/portrait-atlas-lorelei-backup/`. See `FINAL_PORTRAIT_ATLAS.md`.

**Production restriction:** isolated development assets only — not authorization to replace production portraits or deploy.

## Coverage

| Metric | Value |
| --- | --- |
| Distinct NPC portraits (expanded seed) | **200** on `lorsain_phase10` |
| Priority order | President → cabinet → party leaders → Speaker/caucus → legislators → further canonical NPCs |
| Binding key | `canonSeedId` (e.g. `NPC001`) |
| Approval status | `approved-system-atlas` → DB `portrait_variants.moderation_status = approved` |
| Idempotent import | `scripts/seed-npc-portrait-atlas.mjs` |
| Generator | `scripts/gen-npc-portrait-atlas.mjs` (`--expand` for broader coverage) |

Assets: `docs/phase10/portrait-atlas/` (`manifest.json` + `assets/NPC###/{source.svg,80w,200w,400w}.webp`).

Before/after: `docs/phase10/visual-evidence/portrait-before-after/`.

## Import safety

- Matches politicians by `canon_seed_id` / slug patterns.
- Does **not** overwrite approved human-uploaded variants.
- Writes WebPs into isolated `PORTRAIT_STORAGE_ROOT` (Phase 10: `.data/portraits-phase10`).
- Re-running seed is additive/idempotent on content hash.

## Remaining gap

Further NPCs may still use initials depending on seed coverage. Prefer high-traffic figures; lazy-load thumbs.
