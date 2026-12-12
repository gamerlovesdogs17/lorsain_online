# Mobile Horizontal Overflow Investigation (390×844)

**Date:** 2026-12-11  
**Method:** Playwright Chromium viewport 390×844 against Concepts A/B/C home pages.

## Measured scroll widths

| Concept | `documentElement.clientWidth` | `scrollWidth` | Overflow |
|---|---:|---:|---|
| A Editorial | 390 | **643** | Yes (~253px) |
| B Institutional | 390 | **467** | Yes (~77px) |
| C Character | 390 | **687** | Yes (~297px) |

These match the independent measurements (~641 / ~477 / ~688).

## Root causes

### Concept A (`scrollWidth` ≈ 643)

Primary offender: **horizontal nav that does not wrap**.

- `.a-nav-meta`, `.a-nav-links`, and `nowrap` nav links extend past the viewport.
- Brand + link row + session pill + back link sit on one non-wrapping flex row.
- Secondary: tables slightly exceed content width when not constrained in an `overflow-x: auto` wrapper.

### Concept B (`scrollWidth` ≈ 467)

Primary offender: **top status / KPI strip** (`.tb-status`, `.tb-stat`, `.b-stat`) that remains a multi-column flex row on narrow viewports.

### Concept C (`scrollWidth` ≈ 687)

Primary offender: **character masthead** — `.c-masthead-nav` with `nowrap` links plus `.c-masthead-actions` / back link on one row.

## Design implications for Concept D

1. Nav must **collapse** below ~768px (icon+label stack or bottom bar), never a single nowrap desktop row.
2. Player identity pill stays compact; meta text truncates with ellipsis.
3. All flex/grid children use `min-width: 0`.
4. Tables and hemicycle live in `max-width: 100%` / `overflow-x: auto` containers.
5. `html, body { overflow-x: clip; max-width: 100%; }`.

Concept D prototypes apply these rules. Re-verify with `node scripts/overflow-probe.mjs` after updates (extend script to include Concept D).
