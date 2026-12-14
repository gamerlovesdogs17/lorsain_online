# Production-build visual certification

Revision: `eeef964`+ (stabilization stretch)  
Environment: `next build` + `next start` on `:3011`, DB `lorsain_phase10`

## Smoke gate (required)

| Check | Result |
| --- | --- |
| CSS lacks `unparsable` | Pass |
| `.lo-nav-links` → `display:flex` @1440 | Pass |
| `.lo-nav-toggle` → `display:none` @1440 | Pass |
| Homepage hero + horizontal nav | Pass (`after-production-build/01-homepage-desktop-light.png`) |
| Agenda command center | Pass |
| Campaign map fills (not black silhouette) | Pass — was CSS-drop artifact |
| Mobile campaign dark | Pass (route loads; not 404) |

## Root cause link

See `RENDERING_FAILURE_ROOT_CAUSE.md` — Turbopack dropped `shell.css` on invalid UTF-8 `0x97` bytes.
