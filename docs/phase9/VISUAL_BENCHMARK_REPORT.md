# Phase 9B — Visual benchmark report

**Status:** Source-level AHD inspection complete; first Lorsain agenda visual adaptation landed. Live screenshots pending local AHD bootstrap.  
**AHD revision:** `10b65b6c7b8c0be607a2a2011f3a99d780662e75`  
**Brand:** Concept B mark + navy/steel/gold retained.

## How AHD was inspected

- Checkout at `C:\Users\zydlo\OneDrive\Desktop\AHDGame`
- Component tree under `src/components/` (1700+ files) and `src/lib/sidebarWidgets/`, `charts/`, `clientShell/`, `ui/`
- Attempted full UI run: AHD `npm run dev` requires Mongo seed/`bootstrap:full` and secrets; **not launched in this milestone**. Limitation: no live screenshots of light/dark/mobile yet. Benchmarking proceeds from source composition + CSS tokens.

## Screen comparison (source-level)

| Surface | AHD anchor | Lorsain Phase 8/9 | Gap |
| --- | --- | --- | --- |
| Homepage / landing | `components/landing/*` | Marketing / login | AHD sells political world immediately; Lorsain quieter |
| Player desk | Sidebar DueSoon + OfficeDashboard widgets; `/profile` redirect for `/dashboard` | `/agenda` role-adaptive lists | Agenda was readable but visually flat; **urgency stripe now ported** |
| Character creation | `components/character/*`, `onboarding/*` | `/create` | AHD more guided identity |
| Politician dossiers | `profile/*`, `alignment/*`, influence panels | `/politicians/[slug]` + `PoliticianActions` | Actions were undifferentiated buttons; **context select for NPC endorsement requests added** |
| Elections / campaigns | `campaign/*`, `elections/*`, race widgets | `/elections`, `/campaign/[id]` | Campaign desk depth lagging (9G) |
| Relationships | Influence queue / roster | Affinity hidden + public bands | Need dossier relationship panel polish |
| Party HQ | `party-hub/*`, `parties/*` | Party pages | Leadership desk missing |
| Caucuses | `caucus/*` | Limited | Substantive UI thin |
| Legislature | `legislature/*`, `bills/*`, `parliamentary/*` | Assembly bills | Proceedings feel administrative |
| Cabinet | `cabinet/*` | Executive blocks | Portfolio directives UI thin |
| News | `news/*` | `PoliticalNewsFeed` | Still event-log adjacent |
| Nav / mobile | `nav/*`, `navbar/*`, SideTray | `GameShell` drawer | AHD widget tray denser |
| Admin | `admin/dashboard/*` | Admin ops | Separate track |

## Light / dark / mobile (from source)

- AHD uses semantic tokens (`text-muted`, `bg-warning`, `border-card-border`) with dark-leaning defaults in many shells.
- Lorsain Concept B is light-first with design tokens in `design-tokens.css` / `shell.css`.
- Ports must remount AHD structure onto Lorsain tokens; never copy AHD dark purple clusters.
- Mobile: AHD sidebar widgets collapse; Lorsain agenda grid already stacks `<839px` — urgency stripe grid updated for mobile.

## Implemented improvements (this milestone)

1. **AgendaDueItem** — AHD DueSoon urgency stripe adapted to Concept B accent.
2. **PoliticianActions** — endorsement context selector (general / election / leadership / legislative).

## Remaining visual deficiencies

- No countdown “hours/turns left” on agenda rows yet
- Campaign desk still form-like
- Dossiers lack public relationship composition panel
- Legislature / cabinet / party HQ not yet visually upgraded
- Screenshot gallery empty until AHD + Lorsain local captures

See also: `VISUAL_PORTING_REGISTER.md`
