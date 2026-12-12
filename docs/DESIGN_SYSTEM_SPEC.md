# Design System Specification — Lorsain Online

**Status:** Phase 0 · Draft · ONE SYSTEM will be locked after visual review
**Cross-links:** [VISUAL_DESIGN_CONCEPTS.md](./VISUAL_DESIGN_CONCEPTS.md) · [VISUAL_REFERENCE_STUDY.md](./VISUAL_REFERENCE_STUDY.md) · [OPEN_DESIGN_DECISIONS.md](./OPEN_DESIGN_DECISIONS.md) · [PORTRAIT_SYSTEM_DESIGN.md](./PORTRAIT_SYSTEM_DESIGN.md) · [UX_ARCHITECTURE.md](./UX_ARCHITECTURE.md)

---

## 1. System Philosophy

Lorsain Online uses a **single design system** that will be locked after the visual direction review (see [VISUAL_DESIGN_CONCEPTS.md](./VISUAL_DESIGN_CONCEPTS.md)). Until that review is complete, this document defines:

1. The **token architecture** — categories, naming conventions, and the range of values that will be chosen
2. The **component inventory** — what components exist and their behavioral specifications
3. **Three provisional token sets** — one per visual concept (A/B/C), showing how the same architecture is skinned differently

The system is implemented as **lightweight CSS custom properties** (variables). There is no dependency on a heavy runtime UI kit (no MUI, no Chakra, no Ant Design). Component styles are hand-authored on top of the token layer.

> **Lock process:** Once a visual direction is chosen, the winning token set is promoted to `design-tokens.css` and all provisional sets are archived. Component implementations reference only the token names, not raw values, so the lock is a one-file change.

---

## 2. Token Architecture

Tokens are organized in three tiers:

```
Tier 1: Primitives      Raw values (hex colors, px sizes, font families)
Tier 2: Semantic        Named roles (--color-primary, --space-md, --font-body)
Tier 3: Component       Scoped overrides (--button-bg, --nav-item-hover-bg)
```

All tokens are CSS custom properties. Tier 1 is defined once per concept and not used directly in components. Components reference only Tier 2 and Tier 3 tokens.

---

## 3. Token Categories

### 3.1 Color Tokens

**Tier 1 Primitives (illustrative — values set per concept):**
```css
/* Neutrals */
--primitive-neutral-0:   #ffffff;
--primitive-neutral-50:  ...;
--primitive-neutral-100: ...;
--primitive-neutral-200: ...;
--primitive-neutral-300: ...;
--primitive-neutral-500: ...;
--primitive-neutral-700: ...;
--primitive-neutral-900: ...;
--primitive-neutral-950: ...;

/* Brand / Accent */
--primitive-brand-100: ...;
--primitive-brand-300: ...;
--primitive-brand-500: ...;  /* primary brand */
--primitive-brand-700: ...;
--primitive-brand-900: ...;

/* Party System colors (dynamic, not in token file — generated per party) */
/* See §8.3 Party Identity */

/* Semantic status */
--primitive-green-400: ...;
--primitive-green-600: ...;
--primitive-red-400:   ...;
--primitive-red-600:   ...;
--primitive-amber-400: ...;
--primitive-amber-600: ...;
--primitive-blue-400:  ...;
--primitive-blue-600:  ...;
```

**Tier 2 Semantic:**
```css
/* Backgrounds */
--color-bg-base:        /* page background */
--color-bg-surface:     /* card, panel background */
--color-bg-sunken:      /* input, table row alt */
--color-bg-raised:      /* elevated surface (dropdown, modal) */
--color-bg-overlay:     /* modal scrim */

/* Text */
--color-text-primary:   /* body text */
--color-text-secondary: /* secondary / muted text */
--color-text-disabled:  /* placeholder, disabled state */
--color-text-inverse:   /* text on dark/brand backgrounds */
--color-text-link:      /* hyperlinks */
--color-text-link-hover:

/* Brand */
--color-primary:        /* primary brand color */
--color-primary-hover:
--color-primary-active:
--color-primary-subtle: /* tinted background for primary context */

/* Status */
--color-success:
--color-success-subtle:
--color-warning:
--color-warning-subtle:
--color-error:
--color-error-subtle:
--color-info:
--color-info-subtle:

/* Borders */
--color-border-default:
--color-border-strong:
--color-border-focus:   /* focus ring */

/* Political-specific */
--color-vote-aye:       /* green family */
--color-vote-no:        /* red family */
--color-vote-abstain:   /* amber/neutral family */
--color-ideology-left:  /* red/rose family */
--color-ideology-right: /* blue family */
--color-ideology-auth:  /* dark family */
--color-ideology-lib:   /* light/open family */
```

---

### 3.2 Typography Tokens

**Type scales:**

```css
/* Font families */
--font-family-display:  /* Headings, hero text — editorial/serif or strong sans */
--font-family-body:     /* Body text — readable sans */
--font-family-mono:     /* Code, bill text, structured data — monospace */
--font-family-label:    /* UI labels, navigation — compact sans */

/* Size scale (rem-based, 1rem = 16px) */
--font-size-xs:   0.75rem;    /* 12px — captions, metadata */
--font-size-sm:   0.875rem;   /* 14px — secondary text, labels */
--font-size-md:   1rem;       /* 16px — body base */
--font-size-lg:   1.125rem;   /* 18px — body large */
--font-size-xl:   1.25rem;    /* 20px — subheadings */
--font-size-2xl:  1.5rem;     /* 24px — section headings */
--font-size-3xl:  1.875rem;   /* 30px — page headings */
--font-size-4xl:  2.25rem;    /* 36px — hero headings */
--font-size-5xl:  3rem;       /* 48px — display */

/* Line heights */
--line-height-tight:  1.2;
--line-height-snug:   1.375;
--line-height-normal: 1.5;
--line-height-relaxed:1.625;
--line-height-loose:  2;

/* Font weights */
--font-weight-regular: 400;
--font-weight-medium:  500;
--font-weight-semibold:600;
--font-weight-bold:    700;

/* Letter spacing */
--letter-spacing-tight:  -0.02em;
--letter-spacing-normal:  0;
--letter-spacing-wide:    0.025em;
--letter-spacing-wider:   0.05em;
--letter-spacing-widest:  0.1em;  /* all-caps labels */
```

---

### 3.3 Spacing Tokens

Based on a 4px base unit:

```css
--space-0:   0;
--space-px:  1px;
--space-0-5: 0.125rem;  /* 2px */
--space-1:   0.25rem;   /* 4px */
--space-1-5: 0.375rem;  /* 6px */
--space-2:   0.5rem;    /* 8px */
--space-2-5: 0.625rem;  /* 10px */
--space-3:   0.75rem;   /* 12px */
--space-4:   1rem;      /* 16px */
--space-5:   1.25rem;   /* 20px */
--space-6:   1.5rem;    /* 24px */
--space-8:   2rem;      /* 32px */
--space-10:  2.5rem;    /* 40px */
--space-12:  3rem;      /* 48px */
--space-16:  4rem;      /* 64px */
--space-20:  5rem;      /* 80px */
--space-24:  6rem;      /* 96px */

/* Semantic spacing */
--space-component-xs: var(--space-1);    /* tight internal padding */
--space-component-sm: var(--space-2);
--space-component-md: var(--space-4);    /* standard component padding */
--space-component-lg: var(--space-6);
--space-layout-sm:    var(--space-8);    /* section gutters */
--space-layout-md:    var(--space-12);
--space-layout-lg:    var(--space-16);
```

---

### 3.4 Elevation Tokens

Elevation is expressed as box-shadow. Levels correlate to z-index ranges.

```css
/* Elevation levels */
--elevation-0: none;                               /* flat, no shadow */
--elevation-1: 0 1px 2px rgba(0,0,0,0.07);        /* cards, table rows */
--elevation-2: 0 2px 8px rgba(0,0,0,0.10);        /* dropdowns, tooltips */
--elevation-3: 0 4px 16px rgba(0,0,0,0.12);       /* drawers, side panels */
--elevation-4: 0 8px 32px rgba(0,0,0,0.16);       /* modals */
--elevation-5: 0 16px 48px rgba(0,0,0,0.20);      /* toasts, top-layer alerts */

/* Z-index scale */
--z-below:    -1;
--z-base:      0;
--z-raised:   10;
--z-dropdown: 100;
--z-drawer:   200;
--z-modal:    300;
--z-toast:    400;
--z-tooltip:  500;
```

---

### 3.5 Border & Radius Tokens

```css
/* Border widths */
--border-width-thin:   1px;
--border-width-medium: 2px;
--border-width-thick:  4px;   /* accent borders, focus rings */

/* Border radius */
--radius-none:   0;
--radius-sm:     0.125rem;  /* 2px — tight inputs */
--radius-md:     0.25rem;   /* 4px — standard components */
--radius-lg:     0.5rem;    /* 8px — cards, panels */
--radius-xl:     0.75rem;   /* 12px — large cards */
--radius-2xl:    1rem;      /* 16px — modals, drawers */
--radius-full:   9999px;    /* pill badges, avatars */
```

---

### 3.6 Motion Tokens

```css
/* Duration */
--duration-instant:   0ms;
--duration-fast:      100ms;
--duration-normal:    200ms;
--duration-slow:      300ms;
--duration-xslow:     500ms;

/* Easing */
--ease-default:   cubic-bezier(0.4, 0, 0.2, 1);  /* standard */
--ease-in:        cubic-bezier(0.4, 0, 1, 1);
--ease-out:       cubic-bezier(0, 0, 0.2, 1);
--ease-in-out:    cubic-bezier(0.4, 0, 0.2, 1);
--ease-spring:    cubic-bezier(0.34, 1.56, 0.64, 1);  /* bouncy for drawers */
```

All animated properties respect `prefers-reduced-motion: reduce` — transitions set to `--duration-instant` when triggered.

---

## 4. Component Inventory

### 4.1 Navigation

| Component | Description |
|---|---|
| `NavRail` | Vertical left-side rail. Collapsed (icon) and expanded (icon + label) states. Group dividers. Active, hover, disabled states. Unread badge slot. |
| `NavRailItem` | Individual nav item within the rail. |
| `BottomTabBar` | Mobile 5-slot bottom navigation bar. |
| `BottomTabBarItem` | Individual tab. Active, default, badge states. |
| `TopBar` | Persistent top bar. Slots: logo, center, right actions. |
| `NavMoreSheet` | Full-height modal sheet for mobile "More" navigation. |
| `Breadcrumb` | Breadcrumb trail for drawer stacking and deep pages. |

### 4.2 Buttons & Actions

| Component | Variants |
|---|---|
| `Button` | Primary, Secondary, Ghost, Destructive, Link. Sizes: sm, md, lg. States: default, hover, active, disabled, loading. |
| `IconButton` | Icon-only button. Same variants/sizes. |
| `ActionGroup` | Horizontal group of related buttons. Auto-collapses to menu at narrow widths. |
| `SplitButton` | Primary action + dropdown for secondary actions. |
| `FloatingActionButton` | Mobile-only fixed CTA (e.g., Compose). |

### 4.3 Forms

| Component | Description |
|---|---|
| `TextInput` | Single-line text. States: default, focus, error, disabled. Prefix/suffix slots. |
| `Textarea` | Multi-line text. Auto-resize option. Character count. |
| `Select` | Styled native select. |
| `Combobox` | Searchable single/multi select with autocomplete. |
| `Checkbox` | With label and optional description. Indeterminate state. |
| `Radio` | Radio button with label. |
| `RadioGroup` | Grouped radios with optional description per item. |
| `Toggle` | On/off switch. |
| `Slider` | Range slider. Used for ideology placement. Dual-handle variant. |
| `FormField` | Wrapper: label, helper text, error message, required indicator. |
| `FormSection` | Groups related fields with optional title/description. |

### 4.4 Politician Identity

| Component | Description |
|---|---|
| `PoliticianCard` | Medium-sized card: portrait thumbnail, name, party chip, role badge, constituency. Hover reveals quick-action zone. Used in party roster, assembly seat list. |
| `PoliticianChip` | Inline compact: portrait micro-thumbnail + name. Clickable to open Entity Inspector. |
| `PoliticianTile` | Small grid tile: portrait + name only. Used in chamber seat map. |
| `RoleBadge` | Colored pill badge for political roles: PM, Minister, MP, Backbencher, etc. |
| `IdeologyBar` | Horizontal dual-axis indicator (Economic L/R + Social Auth/Lib). |
| `ApprovalMeter` | Circular or bar gauge showing approval percentage. |

### 4.5 Portrait Frames & Placeholders

See [PORTRAIT_SYSTEM_DESIGN.md](./PORTRAIT_SYSTEM_DESIGN.md) for the full compositor spec.

| Component | Description |
|---|---|
| `Portrait` | Renders a character portrait at a specified size (xs/sm/md/lg/xl/full). Handles: loaded, loading, fallback. |
| `PortraitFrame` | Decorative frame overlaid on portrait. Variant per visual concept. |
| `PortraitPlaceholder` | Silhouette placeholder for unset or anonymous characters. Gender-neutral default. |
| `PortraitCompositor` | Full interactive portrait editor (used in CHAR-04, PORT-01). Out of scope for core design system — see Portrait System doc. |

### 4.6 Party Identity

| Component | Description |
|---|---|
| `PartyChip` | Compact inline identifier: party color dot + party name abbreviation. |
| `PartyCard` | Medium card: party name, leader portrait, ideology bar, seat count, polling. |
| `PartyColorSwatch` | Color block with accessible label. Used in legends. |
| `CoalitionBadge` | Shows coalition composition as stacked party chips. |

### 4.7 Data Tables

| Component | Description |
|---|---|
| `DataTable` | Full-featured sortable/filterable table. ARIA grid pattern. Responsive: horizontal scroll at < 768 px. |
| `DataTableRow` | Table row with optional selection, expand, and action menu. |
| `SortableHeader` | Column header with sort affordance and direction indicator. |
| `TablePagination` | Page controls for large tables. |
| `LeaderboardTable` | Specialized variant: rank, portrait, name, stat columns. Used for polling, vote tallies. |

### 4.8 Maps

Phase 3+. Placeholder component inventory:

| Component | Description |
|---|---|
| `ConstituencyMap` | Choropleth map of constituencies. Party/result coloring. Click to inspect. |
| `RegionMap` | Higher-level regional view. |
| `MapTooltip` | Hover/tap tooltip over map features. |

Map implementation TBD (Mapbox vs. Leaflet vs. D3 SVG). See [OPEN_DESIGN_DECISIONS.md](./OPEN_DESIGN_DECISIONS.md).

### 4.9 Charts & Data Visualization

| Component | Description |
|---|---|
| `BarChart` | Horizontal or vertical bar. Used for vote tallies, polling. |
| `LineChart` | Time-series lines. Used for polling trends, approval tracking. |
| `DonutChart` | Seat composition. Used in party breakdown panels. |
| `SwingMeter` | Specialized: animated bidirectional swing indicator for election results. |
| `SeatMap` | Hemicycle / Westminster-style chamber diagram. Each seat is a `PoliticianTile`. |
| `ChartLegend` | Color + label legend. Uses `PartyColorSwatch`. |

All charts are accessible: data tables as hidden fallbacks, all axes labelled, no color-only encoding.

### 4.10 Legislative Documents

| Component | Description |
|---|---|
| `BillDocument` | Full bill text renderer. Sections, clauses, sub-clauses. Scroll anchors. |
| `BillClause` | Individual clause with annotation/amendment overlay capability. |
| `AmendmentMarker` | Inline markup showing proposed additions (green) and deletions (red strikethrough). |
| `BillStatusBadge` | Current legislative stage pill: First Reading, Committee, Third Reading, Royal Assent, etc. |
| `OrderPaperItem` | Single item in the parliamentary agenda. Time, type, title, status. |

### 4.11 Dialogs & Modals

| Component | Description |
|---|---|
| `Dialog` | Standard modal. ARIA `dialog`, focus trap, `Escape` to close. Sizes: sm, md, lg. |
| `ConfirmDialog` | Specialized: confirm/cancel with destructive variant. |
| `AlertDialog` | For destructive or irreversible actions. Requires explicit typed confirmation for extreme actions. |
| `Lightbox` | Full-screen image/portrait viewer. |

### 4.12 Drawers & Sheets

| Component | Description |
|---|---|
| `EntityInspector` | Right-side drawer for entity detail. Tabbed content, breadcrumb stacking, action zone. See [UX_ARCHITECTURE §4](./UX_ARCHITECTURE.md). |
| `NotificationDrawer` | Right-side drawer for notification center. |
| `NavMoreSheet` | Mobile full-height nav sheet (see §4.1). |
| `BottomSheet` | Mobile general-purpose bottom sheet. Swipe to dismiss. |
| `ComposeModal` | Message compose modal. See [UX_ARCHITECTURE §5.4](./UX_ARCHITECTURE.md). |

### 4.13 Notifications & Toasts

| Component | Description |
|---|---|
| `Toast` | Ephemeral notification. Auto-dismiss (5s). Positions: bottom-right (desktop), bottom (mobile). Variants: success, error, warning, info. ARIA `role="status"` or `role="alert"`. |
| `ToastStack` | Container for stacking multiple toasts. Max 3 visible. |
| `NotificationItem` | Single notification row in the drawer. Category icon, text, timestamp, mark-read action. |
| `NotificationBadge` | Unread count bubble on nav icons. |
| `AlertBanner` | Persistent full-width banner for world-wide alerts (election announced, session begins). Dismissible. |

### 4.14 Empty, Loading & Error States

| Component | Description |
|---|---|
| `EmptyState` | Illustration + heading + body text + optional CTA. Covers: no messages, no bills, no results, etc. |
| `Skeleton` | Loading placeholder. Matches the shape of the content being loaded (card, table row, text block). |
| `SkeletonList` | N-item skeleton list. |
| `ErrorState` | Error illustration + heading + retry CTA. Variants: network error, permission error, not found. |
| `PageLoadingOverlay` | Full-page loading state for initial app shell load. |
| `InlineError` | Compact error message for form validation and API errors. |
| `OfflineIndicator` | Top-of-screen banner when WebSocket connection is lost. |

---

## 5. Provisional Token Sets

Three provisional token sets correspond to the three visual concepts. **None is locked.** They share the same token names (§3) but set different values.

> See [VISUAL_DESIGN_CONCEPTS.md](./VISUAL_DESIGN_CONCEPTS.md) for full concept descriptions, palettes, and typography.

### 5.1 Concept A — Editorial (Provisional Set A)

**Character:** Cool-slate contemporary editorial workbench. Playfair Display + IBM Plex Sans. Deep teal accent. Horizontal top nav. Typographic hierarchy carries the visual weight.

```css
/* Provisional Set A — illustrative, not final */
--font-family-display:  "Playfair Display", Georgia, serif;
--font-family-body:     "IBM Plex Sans", "Helvetica Neue", sans-serif;
--font-family-label:    "IBM Plex Sans", "Helvetica Neue", sans-serif;
--font-family-mono:     "IBM Plex Mono", "Courier New", monospace;

--color-bg-base:        #f4f3ef;   /* cool slate off-white */
--color-bg-surface:     #ffffff;
--color-bg-sunken:      #f0eeea;
--color-bg-raised:      #ffffff;

--color-text-primary:   #18181c;   /* near-black, cool cast */
--color-text-secondary: #686878;
--color-primary:        #0a8080;   /* deep teal */
--color-primary-hover:  #0d9e9e;
--color-vote-aye:       #1e8449;
--color-vote-no:        #8b1a1a;

--radius-md:            0.125rem;  /* minimal radius — editorial crispness */
--border-width-thick:   2px;       /* active underline weight */
```

### 5.2 Concept B — Institutional (Provisional Set B)

**Character:** Dark institutional chamber. Deep navy + brass/gold. Cormorant Garamond display + Josefin Sans UI + Source Sans 3 body. Vertical left rail. Ceremonial authority.

```css
/* Provisional Set B — illustrative, not final */
--font-family-display:  "Cormorant Garamond", Georgia, serif;
--font-family-body:     "Source Sans 3", "Helvetica Neue", sans-serif;
--font-family-label:    "Josefin Sans", "Helvetica Neue", sans-serif;
--font-family-mono:     "Source Code Pro", monospace;

--color-bg-base:        #0a1420;   /* deep navy — chamber dark */
--color-bg-surface:     #102035;
--color-bg-sunken:      #0d1a2b;
--color-bg-raised:      #162d47;

--color-text-primary:   #e4d8c0;   /* parchment — warm on dark */
--color-text-secondary: #7a90aa;
--color-primary:        #c9a84c;   /* brass / gold */
--color-primary-hover:  #e8d5a3;
--color-vote-aye:       #2e8b6a;
--color-vote-no:        #c0392b;

--radius-md:            0;         /* sharp edges — institutional */
--border-width-thick:   2px;       /* gold accent line */
```

### 5.3 Concept C — Character (Provisional Set C)

**Character:** Split chrome/paper layout. Charcoal chrome masthead (identity bar) over soft paper content. Space Grotesk throughout + Lora for prose. Violet-blue accent. Character identity always present in the nav bar.

```css
/* Provisional Set C — illustrative, not final */
/* Note: C uses a split chrome/paper layout — tokens below cover the content (paper) zone.
   Chrome zone tokens (masthead, nav) are prefixed --chrome-* in the prototype CSS. */
--font-family-display:  "Space Grotesk", "Helvetica Neue", system-ui, sans-serif;
--font-family-body:     "Space Grotesk", "Helvetica Neue", system-ui, sans-serif;
--font-family-label:    "Space Grotesk", "Helvetica Neue", system-ui, sans-serif;
--font-family-prose:    "Lora", Georgia, serif;

/* Chrome zone (masthead / nav background) */
--color-chrome:         #18181f;   /* charcoal — nav zone */
--color-chrome-ink:     #d8d4f0;   /* lavender-white — text in chrome */

--color-bg-base:        #f5f3ee;   /* soft paper — content zone */
--color-bg-surface:     #ffffff;
--color-bg-sunken:      #eeece6;
--color-bg-raised:      #ffffff;

--color-text-primary:   #1e1e28;   /* paper zone text */
--color-text-secondary: #6e6e82;
--color-primary:        #4350d4;   /* violet-blue */
--color-primary-hover:  #5565e8;
--color-vote-aye:       #2d7a4f;
--color-vote-no:        #c0392b;

--radius-md:            0.375rem;  /* rounded — approachable */
--border-width-thick:   2px;       /* violet active border */
```

---

## 6. Implementation Guidelines

### 6.1 No Runtime UI Kit

Lorsain Online does **not** depend on a runtime component library (MUI, Ant Design, Chakra, Radix UI-based full suites). The design system is:

- CSS custom properties for tokens (single `design-tokens.css` file, swapped at lock)
- Hand-authored component HTML/CSS structures
- Minimal JavaScript for behavior (focus traps, keyboard nav, portal rendering for modals)
- Framework-native patterns for the chosen frontend framework

This keeps the bundle lean, gives full visual control, and avoids fighting a third-party theming system.

### 6.2 Accessibility Infrastructure

All interactive components are built to ARIA specification from the start:
- Buttons, links: semantic HTML only (no `div` buttons)
- Modals/dialogs: ARIA `dialog`, focus trap, `Escape` close
- Navigation: ARIA `nav` + `aria-current="page"` on active items
- Tables: ARIA `grid` for keyboard-navigable data tables
- Live regions: `aria-live` on vote tallies, real-time counts, toast container

### 6.3 Dark Mode

All token sets define both light and dark mode values via `@media (prefers-color-scheme: dark)` and an explicit `.dark` class override. Concept C (Character) is dark-primary; Concepts A and B are light-primary with dark variants.

### 6.4 Component Documentation Format

Each component will be documented with:
1. **Purpose** — when and why to use it
2. **Props / Variants** — API summary
3. **Anatomy** — labeled diagram
4. **States** — default, hover, focus, active, disabled, loading, error
5. **Accessibility notes** — ARIA usage, keyboard behavior
6. **Do / Don't** — common misuse patterns

Component documentation lives in `docs/components/` (Phase 1 build, not Phase 0).

---

## 7. Open Questions

See [OPEN_DESIGN_DECISIONS.md](./OPEN_DESIGN_DECISIONS.md). Key design system open items:

- **Visual direction lock** — the most critical dependency. Everything in §5 is provisional until a direction is chosen.
- **Font licensing** — provisional fonts in Sets A/B/C need licensing confirmation (Google Fonts vs. Adobe Fonts vs. self-hosted).
- **Icon set** — Lucide vs. Phosphor vs. custom SVG. Need decision before component build begins.
- **Maps library** — affects token system only marginally, but needed for Phase 3 component design.
- **Party color system** — dynamically generated colors (by players) need an accessible color generation algorithm ensuring sufficient contrast against all three concept backgrounds.
