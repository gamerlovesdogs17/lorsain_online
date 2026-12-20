# Lorsain design system

The active Lorsain player application uses a PPUSA-inspired political
interface: dark navy navigation, slate canvas, compact cards and dense
tables, blue pill controls and uppercase display headings. This direction
replaced the Stage 2.2 burgundy editorial system in Stage 2.3. The design SSOT
for player screens is `src/app/lorsain.css` with reusable primitives used by
`src/components/lorsain/`. The older AHD token and component reference at the
bottom is generated from `src/app/globals.css` and `src/components/ui/` and is
retained for shared native infrastructure and staff tools; it is not the
design direction for new or reconstructed player screens. Run
`npm run design:build` after changing `src/app/globals.css` or
`src/components/ui/`.

## Active design direction (Stage 2.3)

The visual reference audit was made from public pages of
`https://www.powerplayusa.net/` (home, chamber, executive, parties, elections,
politician and state profiles, economy, court, media, history, calendar,
committees, login and register at desktop and mobile widths). No proprietary
code, branding or assets were reused. Find the recurring conventions below
and the extracted values in
[Stage 2.3 record](rebase/STAGE_2_IDENTITY_OVERHAUL.md).

- **Dark by default.** Stored theme `default` is the PPUSA-style dark navy
  appearance: navbar `#121a33`, slate page canvas `#343a48`, card `#212529`,
  input `#232a36`, border `#4a4f5b`, text `#dee2e6`, muted `#b0b5bd`, link
  `#6ea8fe`, blue accent `#143c6e`/`#1d58a5`, active tab `#475569`, success
  `#18634B`, danger `#a91e2c`, warning `#F0B400`, info `#6edff6` and money
  `#24bf7e`. Page headings are compact functional titles with a bottom rule,
  not full-width blue gradient banners; prominent banners belong to the
  homepage and other pages that genuinely need one.
- **Light is a complete alternative.** Stored theme `light` uses page
  `#bdc8de`, white cards `#ffffff`, input `#f8fafc`, navbar `#15234d`, text
  `#212529`, muted `#465266`, border `#dee2e6`, link `#0a4a9a` and accent
  `#1d58a5`. Navigation, footer, auth pages, Settings, atlas and player
  surfaces switch with it. Public pages no longer force light.
- **Theme choice lives in Settings.** Appearance offers Dark and Light only.
  Legacy stored or account themes (`oled`, `usa`, `broadsheet`, etc.)
  normalise to dark. `ThemeContext` persists the choice in
  `localStorage["ahd-theme"]` and syncs it to the account through
  `PATCH /api/settings/theme`; the root layout sets `data-theme` before paint
  to avoid a flash. Theme selection is applied app-wide and does not change
  gameplay data.
- **Typography.** Self-hosted open fonts in `public/fonts/`: Nunito Sans
  (variable) for body copy at 16px and Libre Franklin (variable, 800/900
  uppercase) for display headings and the homepage campaign band. Geist
  remains only as a fallback. Display headings use tight leading and negative
  tracking; page titles are compact (~32px), not oversized editorial banners.
- **Layout and navigation.** Max content width 1140px. The shared sticky
  navbar is 64px on desktop and 56px on mobile, navy with a compact brand mark
  and wordmark, primary links (Home, My character when signed in, Politics and
  Economy dropdowns, Atlas, The Chronicle), compact icon buttons and pill
  account actions. Desktop navigation collapses to round icon actions and a
  compact menu panel below 1200px. The fictional clock appears only on wide
  screens. Footer is navy with four compact link columns.
- **Components.** Cards use 8px radius and 1px slate borders; buttons, tabs,
  inputs and nav pills use rounded 16px-18px blue pills; active tabs use slate
  `#475569`. Tables are dense with bold headers and subtle row rules. Page
  headers use the compact `.lr-header` rule with a title, short lede and
  controls; do not wrap every page in a matching banner. Section pills sit
  above political content as sub-navigation.
- **Homepage and auth.** Homepage uses the original deterministic hemicycle
  vector graphic (`public/brand/lorsain-hemicycle.svg`) with a centred brand
  mark, two compact entry pills, a red `LATEST` ticker fed by persisted news,
  bills, leadership records and elections, a blue uppercase campaign band and
  three blue/white/blue placard columns over live world facts. Login and
  registration use a centred card over the same original graphic: dark card in
  dark mode, white card in light mode, with the shared navbar and one shared
  navy footer rendered only by `ShellOverlaysFull`.
- **Maps and charts.** Atlas and homepage maps use the dark map canvas with
  blue choropleth scales, teal economy scales and white labels with dark halos.
  Party colours encode political control; historical layers keep dated
  provenance labels. Hemicycles use tightly packed radial columns in
  ideological order, clean party boundaries, linked highlight and dimming
  between chamber and seat list, and no browser-native `<title>` tooltips.
- **Imagery.** No AI-generated images. Use public-domain, appropriately
  licensed or approved portraits and original deterministic graphics only.
  Preserve attribution and licences, and avoid recognisable real-world
  political imagery for Terena.

## Hard rules for player screens

1. **PPUSA-inspired tokens only.** Use `--lr-*` tokens and their Tailwind
   arbitrary values. Do not reintroduce the rejected burgundy/warm-paper
   palette, raw purple/gold decoration or blanket serif headings on player
   surfaces. Raw values are acceptable only in map/chart encoding and the
   fixed navy/blue chrome.
2. **Nunito Sans body and Libre Franklin display.** Serif is retired from the
   player shell, including the Chronicle masthead; `lr-serif` now inherits the
   sans/display stack and is kept only for template compatibility.
3. **Reuse honest primitives.** Prefer dense tables, semantic lists, compact
   forms and institutional header bands over generic card grids. Do not hide
   simple layouts behind unnecessary abstractions, and do not add cards,
   banners, explanations or decoration beyond what the screen needs.
4. **Density by surface.** Overview and profile pages use compact data
   hierarchy; admin, Assembly tables and Settings stay dense and scannable.
5. **Every interactive surface handles loading, empty, unavailable, disabled,
   and error states.** Unavailable data is never rendered as zero; `Ŧ` values
   use `src/lib/currency/lorsainCurrency.ts` and currency names are not repeated
   on unrelated screens.
6. **Player-facing writing stays plain and in-world.** Use simple, natural,
   specific English; no em dashes, rhetorical triads, forced contrasts,
   slogans or generic AI wording. Present Terena as an established country,
   resolve internal ids to names, and keep developer terms out of ordinary
   interfaces. Give NPCs distinct voices.
7. **Single owners.** The shared footer renders only from `ShellOverlaysFull`.
   Page headings stay compact and functional, with no decorative subtitle
   repeated by template.

## Inherited token reference

The generated reference below still lists the twelve legacy global themes
used by shared infrastructure and contrast tests. Only `default` (dark) and
`light` are exposed in Lorsain Settings; every other value normalises to dark
in the active player shell.

Hierarchy: **brand tier** (the 12 themes, each a full palette) → **semantic
tier** (`--color-*` etc., what components consume) → **component tier**
(variant maps inside components, e.g. `Button`'s `variantStyles`).

<!-- GENERATED:tokens -->

_Generated by `npm run design:build` — do not edit this section by hand._

#### Themes (brand tier)

| Theme          | Personality                                                                   |
| -------------- | ----------------------------------------------------------------------------- |
| `default`      | Premium dark — warmed graphite, red primary / blue secondary (baseline theme) |
| `light`        | Clean, airy slate light theme                                                 |
| `oled`         | True-black backdrop; accents brightened to pop on #000                        |
| `usa`          | Patriotic navy / parchment / crimson                                          |
| `pastel`       | Light theme, soft magenta-tinted pastels                                      |
| `dark-pastel`  | Dark surfaces with pastel accents                                             |
| `retro`        | Warm dark amber/olive retro feel                                              |
| `solarized`    | Solarized teal dark with warm gradient body                                   |
| `cloakroom`    | Muted, stately parliamentary dark                                             |
| `broadsheet`   | Light newsprint, ink on paper                                                 |
| `coldwar`      | Stark cold-war dark — olive and red                                           |
| `command-1953` | Phosphor-green command console with radar-era scanlines                       |

#### Semantic tokens (use these — never raw values)

| Token                         | Source var                  | Default-theme value                                                  | Tailwind utilities                                                          |
| ----------------------------- | --------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `--text-body-sm`              | `0.75rem`                   | `0.75rem`                                                            | text-body-sm                                                                |
| `--text-body-sm--line-height` | `calc(1 / 0.75)`            | `calc(1 / 0.75)`                                                     | text-body-sm                                                                |
| `--text-body`                 | `0.875rem`                  | `0.875rem`                                                           | text-body                                                                   |
| `--text-body--line-height`    | `calc(1.25 / 0.875)`        | `calc(1.25 / 0.875)`                                                 | text-body                                                                   |
| `--text-body-lg`              | `1rem`                      | `1rem`                                                               | text-body-lg                                                                |
| `--text-body-lg--line-height` | `calc(1.5 / 1)`             | `calc(1.5 / 1)`                                                      | text-body-lg                                                                |
| `--text-heading`              | `1.25rem`                   | `1.25rem`                                                            | text-heading                                                                |
| `--text-heading--line-height` | `calc(1.75 / 1.25)`         | `calc(1.75 / 1.25)`                                                  | text-heading                                                                |
| `--text-display`              | `1.875rem`                  | `1.875rem`                                                           | text-display                                                                |
| `--text-display--line-height` | `calc(2.25 / 1.875)`        | `calc(2.25 / 1.875)`                                                 | text-display                                                                |
| `--color-background`          | `var(--background)`         | `#14141c`                                                            | bg-background · text-background · border-background                         |
| `--color-foreground`          | `var(--foreground)`         | `#e8e8ee`                                                            | bg-foreground · text-foreground · border-foreground                         |
| `--color-primary`             | `var(--primary)`            | `#4f46e5`                                                            | bg-primary · text-primary · border-primary                                  |
| `--color-primary-foreground`  | `var(--primary-foreground)` | `#ffffff`                                                            | bg-primary-foreground · text-primary-foreground · border-primary-foreground |
| `--border-color-primary`      | `var(--primary-border)`     | `#818cf8`                                                            | —                                                                           |
| `--text-color-primary`        | `var(--primary-ink)`        | `#a5b4fc`                                                            | text-color-primary                                                          |
| `--ring-color-primary`        | `var(--primary-ink)`        | `#a5b4fc`                                                            | —                                                                           |
| `--outline-color-primary`     | `var(--primary-ink)`        | `#a5b4fc`                                                            | —                                                                           |
| `--color-primary-dark`        | `var(--primary-dark)`       | `#4338ca`                                                            | bg-primary-dark · text-primary-dark · border-primary-dark                   |
| `--color-secondary`           | `var(--secondary)`          | `#1d4ed8`                                                            | bg-secondary · text-secondary · border-secondary                            |
| `--color-secondary-dark`      | `var(--secondary-dark)`     | `#1e3a8a`                                                            | bg-secondary-dark · text-secondary-dark · border-secondary-dark             |
| `--color-accent`              | `var(--accent)`             | `#e8e8ee`                                                            | bg-accent · text-accent · border-accent                                     |
| `--color-muted`               | `var(--muted)`              | `#8f8f9d`                                                            | bg-muted · text-muted · border-muted                                        |
| `--color-card`                | `var(--card)`               | `#1d1d2a`                                                            | bg-card · text-card · border-card                                           |
| `--color-card-border`         | `var(--card-border)`        | `#2a2a3d`                                                            | bg-card-border · text-card-border · border-card-border                      |
| `--color-success`             | `var(--success)`            | `#22c55e`                                                            | bg-success · text-success · border-success                                  |
| `--color-success-muted`       | `var(--success-muted)`      | `#16a34a`                                                            | bg-success-muted · text-success-muted · border-success-muted                |
| `--color-warning`             | `var(--warning)`            | `#eab308`                                                            | bg-warning · text-warning · border-warning                                  |
| `--color-warning-muted`       | `var(--warning-muted)`      | `#ca8a04`                                                            | bg-warning-muted · text-warning-muted · border-warning-muted                |
| `--color-gold`                | `var(--gold)`               | `#d4af37`                                                            | bg-gold · text-gold · border-gold                                           |
| `--color-gold-muted`          | `var(--gold-muted)`         | `#b3902c`                                                            | bg-gold-muted · text-gold-muted · border-gold-muted                         |
| `--color-error`               | `var(--error)`              | `#ef4444`                                                            | bg-error · text-error · border-error                                        |
| `--color-error-muted`         | `var(--error-muted)`        | `#dc2626`                                                            | bg-error-muted · text-error-muted · border-error-muted                      |
| `--color-info`                | `var(--info)`               | `#3b82f6`                                                            | bg-info · text-info · border-info                                           |
| `--color-info-muted`          | `var(--info-muted)`         | `#2563eb`                                                            | bg-info-muted · text-info-muted · border-info-muted                         |
| `--color-card-default`        | `var(--card-default)`       | `#1d1d2a`                                                            | bg-card-default · text-card-default · border-card-default                   |
| `--color-card-elevated`       | `var(--card-elevated)`      | `#26263a`                                                            | bg-card-elevated · text-card-elevated · border-card-elevated                |
| `--color-card-muted`          | `var(--card-muted)`         | `#11111a`                                                            | bg-card-muted · text-card-muted · border-card-muted                         |
| `--color-track`               | `var(--track)`              | `#27272a`                                                            | bg-track · text-track · border-track                                        |
| `--color-overlay`             | `var(--overlay)`            | `rgba(0, 0, 0, 0.2)`                                                 | bg-overlay · text-overlay · border-overlay                                  |
| `--color-gov`                 | `var(--gov, #c9a24b)`       | `var(--gov, #c9a24b)`                                                | bg-gov · text-gov · border-gov                                              |
| `--color-gov-soft`            | `var(--gov-soft, #e2c887)`  | `var(--gov-soft, #e2c887)`                                           | bg-gov-soft · text-gov-soft · border-gov-soft                               |
| `--font-sans`                 | `var(--font-geist-sans)`    | `var(--font-geist-sans)`                                             | font-sans                                                                   |
| `--font-mono`                 | `var(--font-geist-mono)`    | `var(--font-geist-mono)`                                             | font-mono                                                                   |
| `--shadow-card`               | `var(--shadow-sm)`          | `0 1px 3px 0 rgb(0 0 0 / 0.5), 0 1px 2px -1px rgb(0 0 0 / 0.4)`      | shadow-card                                                                 |
| `--shadow-panel`              | `var(--shadow-md)`          | `0 4px 12px -1px rgb(0 0 0 / 0.6), 0 2px 4px -2px rgb(0 0 0 / 0.5)`  | shadow-panel                                                                |
| `--shadow-modal`              | `var(--shadow-lg)`          | `0 10px 30px -3px rgb(0 0 0 / 0.7), 0 4px 8px -4px rgb(0 0 0 / 0.6)` | shadow-modal                                                                |
| `--animate-fade-in`           | `fadeIn 0.3s ease forwards` | `fadeIn 0.3s ease forwards`                                          | —                                                                           |

<!-- /GENERATED:tokens -->

Opacity modifiers such as `bg-primary/10` and `border-primary/30` are fine.

### Typography scale

| Class                              | Size        | Use                              |
| ---------------------------------- | ----------- | -------------------------------- |
| `text-body-xs` / `text-body-sm`    | 10px / 12px | Labels, metadata, badges         |
| `text-body` / `text-body-lg`       | 14px / 16px | Normal and prominent body text   |
| `text-heading-sm` / `text-heading` | 18px / 20px | Panel and section headings       |
| `text-heading-lg` / `text-display` | 24px / 30px | Page-level titles or true heroes |

Each class sets a font size and its paired line height (`leading-*` still
overrides the line height). Text inputs, textareas and selects render at 16px
on touch devices whatever their class, because iOS zooms into any smaller
focused field; do not mark a size class `!important` on a text control, or it
will beat that rule.

Use the display scale sparingly; compact panels use smaller headings that fit
their container. Ensure labels and button text fit at mobile widths.

## Layout patterns

### App shell and constrained content

```tsx
<div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{/* content */}</div>
```

Add bottom padding for the status bar only on page shells that can be clipped
by the fixed footer/status UI. Do not blindly add `pb-16` to nested panels.

### Cards and panels

```tsx
<div className="rounded-lg border border-card-border bg-card p-4 shadow-card">...</div>
```

Use cards for repeated items, panels, modals, and framed tools. Avoid nesting
cards inside cards unless the local page pattern already does it. Interactive
cards may use `card-hover` only when actually clickable.

### Hero headers

Some country and overview pages use an image hero with a stats strip
(`HeroStatsStrip`). Follow that pattern when editing those pages; use a hero
only when it identifies a country, institution, place, or major game object.
Operational tools and admin pages stay dense — no hero.

### Status color pattern

```ts
const colorMap = {
  success: { bg: "bg-success/10", border: "border-success/30", text: "text-success" },
  warning: { bg: "bg-warning/10", border: "border-warning/30", text: "text-warning" },
  error: { bg: "bg-error/10", border: "border-error/30", text: "text-error" },
  info: { bg: "bg-info/10", border: "border-info/30", text: "text-info" },
  primary: { bg: "bg-primary/10", border: "border-primary/30", text: "text-primary" },
};
```

## Component authoring rule

Compose component styles in this order, each layer overriding the previous:
**Base → Variants → Sizes → States → Overrides** (`className` prop last).
`Button.tsx` is the reference implementation of this pattern.

## Component inventory

<!-- GENERATED:components -->

_Generated by `npm run design:build` — do not edit this section by hand._

### Card

Source: `src/components/ui/Card.tsx`

```ts
export interface CardProps {
  children: React.ReactNode;
  /** Optional heading rendered in a bordered header strip above the body. */
  title?: React.ReactNode;
  /** Right-aligned content in the header strip (counts, links, toggles). */
  action?: React.ReactNode;
  /** Body padding. Use "none" when the child manages its own spacing. */
  padding?: CardPadding;
  /** Dashed border + centred text, for "nothing here yet" blocks. */
  variant?: "solid" | "dashed";
  className?: string;
}
```

### CardSubLabel

Source: `src/components/ui/Card.tsx`

Props: see `src/components/ui/Card.tsx` (no <Name>Props block).

### Skeleton

Loading placeholder blocks. Source: `src/components/ui/Skeleton.tsx`

```ts
interface SkeletonProps {
  className?: string;
}
```

### CardSkeleton

Card-shaped loading placeholder. Source: `src/components/ui/loading-skeletons.tsx`

```ts
interface CardSkeletonProps {
  className?: string;
  children: React.ReactNode;
}
```

### StatGridSkeleton

Stat grid loading placeholder. Source: `src/components/ui/loading-skeletons.tsx`

```ts
interface StatGridSkeletonProps {
  /** Grid columns. Default: 2 */
  cols?: number;
  /** Number of chips to render. Default: 4 */
  count?: number;
  className?: string;
}
```

### ListRowSkeleton

List row loading placeholder. Source: `src/components/ui/loading-skeletons.tsx`

```ts
interface ListRowSkeletonProps {
  /** Number of text lines after the icon. Default: 2 */
  lines?: number;
  /** Whether to include a rounded badge on the right. Default: false */
  withBadge?: boolean;
  className?: string;
}
```

### TabRowSkeleton

Tab row loading placeholder. Source: `src/components/ui/loading-skeletons.tsx`

```ts
interface TabRowSkeletonProps {
  /** Number of tab placeholders. Default: 5 */
  count?: number;
  className?: string;
}
```

### PageHeaderSkeleton

Page header loading placeholder. Source: `src/components/ui/loading-skeletons.tsx`

```ts
interface PageHeaderSkeletonProps {
  /** Whether to show a back nav link skeleton at the top */
  withBackNav?: boolean;
  className?: string;
}
```

### Toast

Transient notifications. Source: `src/components/ui/Toast.tsx`

```ts
interface ToastProps {
  message: string;
  variant?: ToastVariant;
  duration?: number;
  onClose: () => void;
}
```

### EmptyState

Zero-data states. Source: `src/components/ui/EmptyState.tsx`

```ts
interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
  /** Custom action element (overrides actionLabel/actionHref/onAction when provided) */
  action?: React.ReactNode;
  className?: string;
}
```

### Label

Form field labels. Source: `src/components/ui/Label.tsx`

```ts
interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  children: React.ReactNode;
  required?: boolean;
}
```

### Input

Form text fields. Source: `src/components/ui/Input.tsx`

Props: see `src/components/ui/Input.tsx` (no <Name>Props block).

### Button

Buttons and loading button states. Source: `src/components/ui/Button.tsx`

```ts
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  children: React.ReactNode;
  isLoading?: boolean;
}
```

### Slider

Range inputs. Source: `src/components/ui/Slider.tsx`

```ts
interface SliderProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Color variant for the slider */
  variant?: SliderVariant;
  /** Show value tooltip on hover/drag */
  showTooltip?: boolean;
  /** Format the tooltip value */
  formatTooltip?: (value: number) => string;
}
```

### ResponsiveTable

Tables that need horizontal overflow handling. Source: `src/components/ui/ResponsiveTable.tsx`

```ts
interface ResponsiveTableProps<T> {
  columns: ResponsiveTableColumn<T>[];
  data: T[];
  keyExtractor: (row: T) => string;
  emptyMessage: string;
  footer?: ReactNode;
  renderActions?: (row: T) => ReactNode;
  cardClassName?: string;
}
```

### SectionLabel

Section headings inside panels. Source: `src/components/ui/SectionLabel.tsx`

```ts
interface SectionLabelProps {
  children: React.ReactNode;
  as?: "h2" | "h3" | "h4" | "p" | "span";
  className?: string;
}
```

### LoadingSpinner

Inline spinner. Source: `src/components/ui/LoadingSpinner.tsx`

```ts
interface LoadingSpinnerProps {
  /** Label shown below the spinner */
  label?: string;
  /** Size variant: 'sm' (h-6), 'md' (h-8, default), 'lg' (h-12) */
  size?: "sm" | "md" | "lg";
  /** Use min-height for centering in containers */
  centered?: boolean;
  /** Custom className for the container */
  className?: string;
}
```

### ErrorPageContent

Shared error page body. Source: `src/components/ui/ErrorPageContent.tsx`

```ts
interface ErrorPageContentProps {
  /** Error object from Next.js error boundary */
  error: Error & { digest?: string };
  /** Reset function from Next.js error boundary */
  reset: () => void;
  /** Overrides the plain-language title for the error code */
  title?: string;
  /** Page-specific lead sentence */
  description?: string;
  /** Log prefix for console.error (e.g., "Dashboard error") */
  logPrefix?: string;
  /** Navigation links to show (defaults to Dashboard) */
  navigationLinks?: NavigationLink[];
  /** Use min-h-screen (true) or min-h-[50vh] (false) */
  fullScreen?: boolean;
}
```

### ErrorPanel

Source: `src/components/ui/ErrorPanel.tsx`

```ts
export interface ErrorPanelProps {
  error: Error & { digest?: string };
  reported: ReportedError;
  onRetry: () => void;
  /** Overrides the plain-language title for the error code. */
  title?: string;
  /** Page-specific lead sentence shown before the generic explanation. */
  description?: string;
  links?: ErrorPanelLink[];
  fullScreen?: boolean;
  /** False where the in-game reporter cannot mount (outside app providers). */
  allowReport?: boolean;
}
```

### MobileSelect

Native select styled for mobile. Source: `src/components/ui/MobileSelect.tsx`

```ts
interface MobileSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: MobileSelectOption[];
  placeholder?: string;
  className?: string;
  label?: string;
}
```

### HeroStatsStrip

Hero header stat strips. Source: `src/components/ui/HeroStatsStrip.tsx`

```ts
export interface HeroStatsStripProps {
  children: ReactNode;
  className?: string;
  /** `overlay` matches the Campaign Operations hero (muted strip over the card edge). */
  variant?: HeroStatsStripVariant;
  /**
   * `scroll` — classic horizontal strip (default, used across the app).
   * `grid` — wraps into a 2→5 column mosaic; prefer on data-heavy mobile heroes
   * (e.g. corporation investor vitals) so long currency values cannot collide.
   */
  layout?: HeroStatsStripLayout;
}
```

### Tooltip

Hover/focus tooltips. Source: `src/components/ui/Tooltip.tsx`

```ts
interface TooltipProps {
  content: string;
  /** Accessible name for the trigger button. */
  label?: string;
  /** A date footnote uses an asterisk instead of the default info icon. */
  variant?: "info" | "footnote";
}
```

### Modal

Dialogs and confirmations. Source: `src/components/ui/Modal.tsx`

```ts
interface ModalProps {
  open: boolean;
  /**
   * Either a plain string (rendered as `<h2>`) or a ReactNode for custom
   * header layouts (icon + title + subtitle, multi-line headers, etc.).
   */
  title: string | ReactNode;
  children: ReactNode;
  onClose: () => void;
  /** Tailwind max-width class for the dialog. Defaults to `max-w-md`. */
  maxWidthClass?: string;
  /**
   * Whether pressing Escape calls `onClose`. Default `true`.
   * Set to `false` for dialogs that must be dismissed deliberately
   * (e.g. multi-step flows partway through irreversible actions).
   */
  closeOnEscape?: boolean;
  /**
   * Switch the outer container from centered to top-aligned with
   * `overflow-y-auto py-8`, so long-form content (e.g. propose-bill
   * forms) scrolls without clipping. Default `false`.
   */
  scrollable?: boolean;
  /**
   * Right-aligned slot in the header row, rendered between the title
   * and the close-X. Useful for admin/status badges, GitHub links, etc.
   */
  headerActions?: ReactNode;
  /**
   * Class names applied to the body wrapper around `children`. Defaults
   * to `px-5 pb-5` (matches the inherited inner-padding layout). Pass
   * `"p-0"` (or any custom string) to opt out — useful for dialogs that
   * want edge-to-edge bordered sections inside the body.
   */
  bodyClassName?: string;
  /** A restrained, internally scrolling panel for desktop settings forms. */
  variant?: "default" | "panel";
}
```

### Badge

Status and category badges. Source: `src/components/ui/Badge.tsx`

```ts
interface BadgeProps {
  children: React.ReactNode;
  color?: BadgeColor;
  variant?: BadgeVariant;
  dot?: boolean; // small colored dot prefix
  live?: boolean; // live-state dot (overrides dot)
  className?: string;
}
```

### BadgeCount

Numeric count badges. Source: `src/components/ui/Badge.tsx`

```ts
interface BadgeCountProps {
  count: number | string;
  color?: BadgeColor;
  className?: string;
}
```

### TallyBadge

Vote tally badges. Source: `src/components/ui/Badge.tsx`

```ts
interface TallyBadgeProps {
  yea: number;
  nay: number;
  abstain?: number;
  className?: string;
}
```

### LiveDot

Live/pulsing indicator dot. Source: `src/components/ui/Badge.tsx`

```ts
interface LiveDotProps {
  color?: BadgeColor;
}
```

### NewFeatureBadge

Source: `src/components/ui/NewFeatureBadge.tsx`

Props: see `src/components/ui/NewFeatureBadge.tsx` (no <Name>Props block).

### Figure

Source: `src/components/ui/Figure.tsx`

```ts
interface FigureProps extends MoneyOptions {
  value: number | null | undefined;
  kind: FigureKind;
  /** Tone override. Plain figures are neutral by default. */
  tone?: Tone;
  /** Overrides money formatting, e.g. the currency context's converter. */
  formatMoneyValue?: (amount: number) => string;
  digits?: number;
  className?: string;
}
```

### Delta

Source: `src/components/ui/Figure.tsx`

```ts
interface DeltaProps extends MoneyOptions {
  value: number | null | undefined;
  kind: DeltaKind;
  /** True when a rise is bad, e.g. a cost. */
  invert?: boolean;
  formatMoneyValue?: (amount: number) => string;
  digits?: number;
  className?: string;
}
```

<!-- /GENERATED:components -->
