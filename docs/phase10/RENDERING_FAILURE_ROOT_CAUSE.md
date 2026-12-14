# Rendering failure — root cause

## Verdict

**Not a design-system redesign issue.** Phase 10 evidence looked unstyled because Turbopack dropped `shell.css` during `next dev --turbopack`.

## Observed failure mode

Compiled CSS chunk contained:

```text
/* unparsable [project]/apps/web/src/styles/shell.css [app-client] (css) */
```

Effects:

- `.lo-nav-links { display: flex }` never applied → vertical stacked menu
- `.lo-nav-toggle { display: none }` never applied → hamburger visible on desktop
- Layout/spacing/button rules from `shell.css` missing
- Partial chrome remained from `concept-e.css` / tokens (nav background color, fonts) → “half styled” look

Production webpack CSS (`next build`) **did** include `shell.css` (`lo-shell`, `lo-nav-links` present). Evidence captures used the Turbopack **dev** server on port 3010.

## Root cause

Two comment lines in `apps/web/src/styles/shell.css` contained a lone Windows-1252 em dash byte `0x97` (invalid UTF-8):

- `/* Phase 5D Wave A … shell / hero / auth / search */`
- `/* Phase 5D corrections … map picker, tutorial, institutional banners */`

Turbopack’s CSS pipeline treats the file as UTF-8; invalid bytes made the entire `shell.css` **unparsable**, so it was omitted from the bundle.

Standalone `lightningcss@1.33` accepted the buffer more leniently, which masked the issue outside Turbopack.

## Fix

Replace the invalid `0x97` bytes with ASCII `-` in those comments. After restart:

| Check | Before | After |
| --- | --- | --- |
| `unparsable` marker | present | absent |
| Compiled CSS size | ~34 KB | ~93 KB |
| CSS rules | ~233 | ~688 |
| `.lo-nav-links` display | `block` | `flex` |
| `.lo-nav-toggle` display | `inline-block` | `none` |

## Capture quality gate (required going forward)

Before accepting screenshots:

1. Assert CSS response does not contain `unparsable`.
2. Assert computed `.lo-nav-links` → `display: flex` at desktop width.
3. Assert `.lo-nav-toggle` → `display: none` at ≥768px.
4. Prefer production `next start` captures for certification archives.
