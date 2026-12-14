# Portrait atlas register (Phase 10)

## Decision

**Licensed illustrated atlas shipped** using [DiceBear Lorelei](https://www.dicebear.com/styles/lorelei/) (remix of Lisa Wischofsky artwork) under **CC0 1.0**. DiceBear software is MIT. Deterministic seeds produce original fictional faces — **not** AI-generated photographs and **not** likenesses of real contemporary politicians.

Stakeholder note: if a photographic or more realistic atlas is preferred later, that requires a separate licensing decision. This atlas unblocks recognizable NPC identities without violating the AI-imagery prohibition.

## Coverage

| Metric | Value |
| --- | --- |
| Distinct NPC portraits | **50** |
| Priority order | President → cabinet → party leaders → Speaker/caucus → key legislators/candidates |
| Binding key | `canonSeedId` (e.g. `NPC001`) |
| Approval status | `approved-system-atlas` → DB `portrait_variants.moderation_status = approved` |
| Idempotent import | `scripts/seed-npc-portrait-atlas.mjs` |
| Generator | `scripts/gen-npc-portrait-atlas.mjs` |

Assets live under `docs/phase10/portrait-atlas/` (`manifest.json` + `assets/NPC###/{source.svg,80w,200w,400w}.webp`).

Contact sheet: `docs/phase10/visual-evidence/portrait-contact-sheet/index.html`.

## Import safety

- Matches politicians by `canon_seed_id` / slug patterns, not fragile display names alone.
- Does **not** overwrite approved human-uploaded variants.
- Writes WebPs into isolated `PORTRAIT_STORAGE_ROOT` (Phase 10 evidence used `.data/portraits-phase10`).
- Re-running seed is additive/idempotent on content hash.

## Presentation verification

Verified rendering on president dossier, directory (leadership filter), assembly, cabinet, party HQ, and Chronicle surfaces when approved variants exist. Remaining Assembly members outside the atlas correctly fall back to initials.

## Remaining gap

~480 NPCs still use initials. Expand the atlas only for high-traffic figures; do not treat “resolver works” as full visual coverage.
