# Visual Design Concepts — Lorsain Online

**Status:** Phase 0 · **Provisional Concept D under review** (A/B/C archived as references)  
**Cross-links:** [DESIGN_SYSTEM_SPEC.md](./DESIGN_SYSTEM_SPEC.md) · [VISUAL_REFERENCE_STUDY.md](./VISUAL_REFERENCE_STUDY.md) · [OPEN_DESIGN_DECISIONS.md](./OPEN_DESIGN_DECISIONS.md) · [PORTRAIT_SYSTEM_DESIGN.md](./PORTRAIT_SYSTEM_DESIGN.md) · [UX_ARCHITECTURE.md](./UX_ARCHITECTURE.md) · [OVERFLOW_INVESTIGATION.md](./OVERFLOW_INVESTIGATION.md)

**Prototype references:**
- **Concept D (provisional):** `prototypes/concept-d/` · screenshots `docs/qa/concept-d/`
- Concept A: `prototypes/concept-a-editorial/`
- Concept B: `prototypes/concept-b-institutional/`
- Concept C: `prototypes/concept-c-character/`

---

## Concept D — Contemporary Political Strategy (PROVISIONAL)

**Status:** Stakeholder-selected synthesis · **not final production approval**  
**Mix guidance:** ~60% A editorial identity · ~25% B institutional composition · ~15% C character interaction  
**Screens:** Agenda (Home), Assembly, Profile, Party, Elections, Messages, Character creation  
**QA screenshots:** desktop 1440×900, tablet 1024×768, tablet-portrait 834×1194, mobile 390×844 in [`docs/qa/concept-d/`](./qa/concept-d/)

### Core idea

A playable political workplace: editorial clarity for dense information, institutional stagecraft where it matters (the chamber), and persistent multiplayer identity everywhere else. Home is an **action inbox**, not a KPI dashboard. Hidden simulation metrics stay hidden; players see whip estimates, poll ranges, and uncommitted vote bands.

### From A (majority)

- Stone/paper neutrals (`#f4f3ef`), ink text, one teal accent (`#0a7a7a`)
- Source Serif 4 + Source Sans 3 as **local WOFF2** (no Google Fonts CDN)
- Editorial hierarchy, hairline rules, dense but scannable tables

### From B

- Assembly hemicycle as dominant stage (dark chamber panel, majority callouts)
- Institutional order paper / bill procedure framing

### From C

- Persistent compact player pill in nav (portrait + name + district + online)
- Relationship and negotiation gravity (messages, deals, endorsements)

### Required improvements addressed

| Requirement | Concept D response |
|---|---|
| Reduce KPI / dashboard residue | Agenda is pending decisions + messages + schedule |
| Multiplayer home | Online players strip; deal/whip/endorsement cards |
| Messages & negotiations | Dedicated Messages screen + deal threads on Agenda |
| Persistent identity | Nav player pill on every screen |
| Hemicycle centerpiece | Assembly stage panel |
| Electoral geography | 21 divisions + 48 STV districts C001–C048 from canon |
| Profile customization | Interaction controls + human/NPC portrait contrast |
| Imperfect information | Ranges, “Likely Aye”, uncommitted bands — no trait meters |
| Local fonts / bandwidth | Local WOFF2; SVG icons; zero NPC image requests |
| Mobile overflow | Fixed for D (`scrollWidth` = 390 at 390 viewport); A/B/C diagnosed in OVERFLOW_INVESTIGATION |

### Review gate

Phase 1 production must **not** begin until Concept D is explicitly approved (or revised again). A/B/C remain comparative archives only.

---

## Preamble: Concepts A–C (archived exploration)

Three materially different directions were developed first. They are retained for comparison. They are **not** production candidates.

- **Concept A** — cool editorial workbench.
- **Concept B** — immersive institutional chamber stage.
- **Concept C** — character-masthead political sim.

> **Tracked in:** [OPEN_DESIGN_DECISIONS.md](./OPEN_DESIGN_DECISIONS.md) · OD-VA1 provisional Concept D

---

## Concept A — Editorial

**Prototype:** `prototypes/concept-a-editorial/`

### Core Idea

The game world is treated as a cool, serious subject of ongoing analysis. Every screen feels like a contemporary digital editorial workbench — structured, precise, cool-toned. The player views political events through the lens of a rigorous publication: information is organised, hierarchies are typographic, whitespace is purposeful. Typography carries most of the visual weight; colour is used sparingly and with intent. Nothing here is warm newsprint — this is the crisp, cool composure of a modern political data publication.

### Palette

| Role | Value | Notes |
|---|---|---|
| Background | `#f4f3ef` | Cool slate off-white |
| Surface | `#ffffff` | Clean white cards |
| Surface-2 | `#f0eeea` | Recessed / sunken surface |
| Ink (primary text) | `#18181c` | Near-black, cool cast |
| Ink-2 (secondary text) | `#2e2e38` | Dark cool grey |
| Muted text | `#686878` | Medium cool grey |
| Subtle text | `#9898a8` | Receded cool grey |
| Rule / Border | `#d4d2cc` | Cool mid-grey |
| Rule light | `#e8e6e0` | Hairline divider |
| Teal / Accent | `#0a8080` | Deep teal — links, active states |
| Teal light | `#e4f4f4` | Tinted teal background |
| Crimson | `#8b1a1a` | Opposition / no vote |
| Tag background | `#ebe9e4` | Label chips |

**Dark mode palette:** When dark mode is specified, the cool slate background inverts to a deep cool-dark tone, with `#f4f3ef` text, maintaining the cool neutrals. Accent teal lightens for dark-background contrast. Full dark mode token values are TBD — not yet defined in the prototype.

### Typography

**Display:** Playfair Display
- Used for: Page headings, section headers, bill titles, stat values, countdown numbers
- Weight: SemiBold 600 (section headers), Bold 700 (hero headings); Italic for pull-quotes
- Rendering: Tight letter-spacing at headline scale (−0.02em to −0.03em); beautiful at large sizes

**Body / UI:** IBM Plex Sans
- Used for: All body text, labels, navigation links, card headers, form elements
- Weight: Light 300 (subtitles), Regular 400, Medium 500 (nav active), SemiBold 600 (labels)
- Note: IBM Plex Sans is not Inter. It has a more precise, slightly technical character — appropriate for political data presentation.

**Mono:** IBM Plex Mono
- Used for: Session labels, vote tallies, date stamps, procedural codes, monospace metadata

**Type hierarchy visual rhythm:**
```
EYEBROW / LABEL        IBM Plex Sans · 0.68–0.72rem · 600 weight · 0.12–0.16em tracking · Uppercase
Section Header         Playfair Display · 1.5rem · 600 weight
Page H1                Playfair Display · clamp(1.8rem, 3vw, 2.6rem) · 700 weight · −0.03em
Body text              IBM Plex Sans · 0.84–0.9rem · 400 weight · 1.55 line-height
Secondary text         IBM Plex Sans · 0.84rem · 300 weight
Nav links              IBM Plex Sans · 0.78rem · 500 weight · 0.03em tracking
Metadata / dates       IBM Plex Mono · 0.65–0.72rem · 400 weight
```

### Layout Philosophy

Grid-dominant. Content is organized in clear horizontal bands. Cards align to a strict 12-column grid. Generous whitespace between sections. Strong typographic hierarchy means color is secondary — a page works in greyscale. Navigation bar is minimal, typographic — a 46px horizontal strip with thin rules as dividers.

**Home screen layout in Concept A:**
```
┌─────────────────────────────────────────────────────────────┐
│  TURN HEADLINE  ————————————————————  [Date · Turn 14]      │
│  "Legislature convenes for the autumn session"               │
├──────────────────────────┬──────────────────────────────────┤
│  PRIORITY FEED           │  WORLD BRIEFING                  │
│  ┌──────────────────┐    │  Economy ▲ · Approval ▼          │
│  │ Whip notice      │    │  "Opposition files motion of…"   │
│  │ Vote: 2h 14m     │    │                                  │
│  └──────────────────┘    │  PARTY PULSE                     │
│  ┌──────────────────┐    │  [Party A] ■■■■■□ 48%            │
│  │ Amendment to…    │    │  [Party B] ■■■□□□ 31%            │
│  └──────────────────┘    │  [Party C] ■□□□□□ 21%            │
└──────────────────────────┴──────────────────────────────────┘
```

### Navigation

Concept A uses a **sticky horizontal top bar** (`.a-nav`), not a sidebar rail:

- **Brand block** on the far left: serif logotype (`--font-serif`) + a 1px vertical rule separator
- **Section links** arranged horizontally across the bar: `0.78rem` · 500 weight · `0.03em` tracking · muted colour at rest
- **Active state:** 2px teal bottom-border (`var(--teal)`) + teal text — no background fill
- **Right meta zone:** session label in IBM Plex Mono (bordered pill, `2px 7px` padding), back-link in subtle grey
- Bar height: `46px`; full-width with `max-width: 1300px` centered content; `1px` bottom rule

This is the horizontal nav grammar of a contemporary editorial publication — the section navigation of a serious digital political magazine mapped onto a game interface. The nav communicates breadth of coverage without occupying vertical space.

### Character Presentation

Portraits are framed as editorial photography — rectangular or slightly rounded, never circular. They appear at precise positions within editorial layouts. On profiles, the portrait is a contained rectangle in the left column, with text columns to the right. On assembly seats, portraits are small rectangular thumbnails in a grid.

The "editorial portrait" frame (see `PortraitFrame` component) has a thin-ruled rectangular border with a name caption plate underneath — evoking a newspaper photograph caption.

**Concept A is the best fit for:** Players who value political simulation over character roleplay; news readers; strategy gamers who want dense information.

### Iconography

Thin-stroke icons (1.5px stroke, no fill). Referencing Lucide or similar line icon sets. Icons are purposely understated — the words carry more weight than the icons in this concept.

### Data Visualization

Charts use the editorial palette — teal primary bars (`#0a8080`), cool grey secondaries. The seat map (hemicycle) uses party colors but with muted saturation — no neon. The polling line charts have a cool-toned infographic quality: minimal grid lines, labelled endpoints, clean axes.

### Artistic Identity

Concept A references: *The Economist*, *Le Monde diplomatique*, *Politico Europe*, *FiveThirtyEight* (pre-acquisition), BBC election graphics, Swedish newspaper design traditions. The game world is taken seriously as a political space; the visual design signals rigor and credibility.

---

## Concept B — Institutional

**Prototype:** `prototypes/concept-b-institutional/`

### Core Idea

The player sits at the operational centre of a living institution. The UI evokes bespoke software commissioned for a parliamentary chamber — purposeful, ceremony-aware, authoritative. Deep navy surfaces recall the mahogany and green leather of old assembly chambers; brass accents echo engraved nameplates and official seals. This is not an open government portal; it is the hidden operational console of power.

### Palette

| Role | Value | Notes |
|---|---|---|
| Background | `#0a1420` | Deep navy — chamber dark |
| Background-2 | `#0d1a2b` | Slightly elevated dark |
| Surface | `#102035` | Panel / card surface |
| Surface-2 | `#162d47` | Raised within surface |
| Surface-3 | `#1c3758` | Highest elevation |
| Ink (primary text) | `#e4d8c0` | Parchment — warm on dark navy |
| Ink-2 (secondary text) | `#c8b89a` | Faded parchment |
| Muted text | `#7a90aa` | Blue-grey mid |
| Subtle text | `#4e6480` | Receded / disabled |
| Rule | `rgba(120,150,180,0.18)` | Subtle divider on dark |
| Rule bright | `rgba(120,150,180,0.32)` | Visible rule |
| Gold / Accent | `#c9a84c` | Brass — links, active states, highlights |
| Gold light | `#e8d5a3` | Bright brass for major headings |
| Gold dim | `rgba(201,168,76,0.18)` | Active item background tint |
| Gold glow | `rgba(201,168,76,0.08)` | Hover background wash |
| Crimson | `#c0392b` | Defeat / no vote |
| Success | `#2e8b6a` | Passage / aye |

**Light mode:** Concept B is **dark-primary** — the deep navy is the base. A light variant (cool grey base, navy text) is a possible secondary mode for official document contexts, but the prototype is dark-primary throughout.

### Typography

**Display:** Cormorant Garamond
- Used for: Brand wordmark, page headings, chamber display text, stat values
- Weight: Regular 400 (body headings), SemiBold 600, Bold 700 (hero display)
- Rendering: Stately at large sizes; `0.02em` letter-spacing on headings; gold-tinted for major titles (`var(--gold-light)`)

**UI / Labels:** Josefin Sans
- Used for: Navigation links, panel headers, breadcrumbs, all-caps labels, section identifiers
- Weight: Light 300, Regular 400, SemiBold 600
- Rendering: Geometric, wide-tracked uppercase labels — the "official seal" typeface of this concept; `0.22em` tracking on labels, `0.06em` on nav links

**Body:** Source Sans 3
- Used for: Body text, event listings, table content, descriptions
- Weight: Light 300 (subtitles), Regular 400, SemiBold 600 (emphasis)

**Type hierarchy:**
```
EYEBROW / LABEL        Josefin Sans · 0.6rem · 600 · 0.22em tracking · Uppercase · gold
Nav links              Josefin Sans · 0.78rem · 400 · 0.06em tracking · muted at rest
Page H1                Cormorant Garamond · clamp(2rem, 3.5vw, 3rem) · 400 · gold-light colour
Section / display      Cormorant Garamond · large · ceremonial weight
Stat values            Cormorant Garamond · 2.2rem · 400 · gold-light
Body text              Source Sans 3 · 0.84rem · 400 · 1.55 lh
Secondary text         Source Sans 3 · 0.84rem · 300
```

### Layout Philosophy

Function-first. Information density is higher than Concept A — the institutional player expects tables, lists, and structured data. Cards are used generously but are more functional than editorial. The layout is columnar and form-driven. GOV.UK and HMRC digital service design are reference points.

**Key difference from Concept A:** Concept B uses more structural components (data tables, status tags, structured forms) where Concept A would use editorial cards. The assembly screen, for example, looks like a formal legislative tracking system.

**Home screen layout in Concept B:**
```
┌───────────────────────────────────────────────────────────────┐
│  [STATUS BANNER]  Turn 14 in progress · Session convened      │
├──────────────────┬──────────────────┬─────────────────────────┤
│  PENDING ACTIONS │  RECENT EVENTS   │  INSTITUTIONS OVERVIEW  │
│  ─────────────── │  ─────────────── │  ─────────────────────  │
│  ● Vote: 2h 14m  │  · Bill passed   │  Assembly  [ACTIVE]     │
│  ● Party msg ×3  │  · PM appointed  │  Govt      [STABLE]     │
│  ● Nomination    │  · Election conf │  Elections [UPCOMING]   │
└──────────────────┴──────────────────┴─────────────────────────┘
```

### Navigation

Concept B uses a **fixed 220px vertical left rail** (`.b-rail`):

- **Brand block** at top: Cormorant Garamond wordmark (`1.5rem · 400 · 0.08em tracking`) + Josefin Sans subtitle below (`0.6rem · 0.22em tracking · uppercase`)
- **Section groups**: Josefin Sans `0.6rem` uppercase group labels, then nav links with `0.06em` tracking and left icon slots
- **Active state:** 2px gold left-border + `rgba(201,168,76,0.18)` background wash + gold text colour
- **Hover state:** `rgba(201,168,76,0.08)` gold glow wash, no border
- **Rail footer:** session identifier + back-link in Josefin Sans subtle type; pinned to bottom via `margin-top: auto`
- Rail is `position: sticky; height: 100vh` — the main layout is flex with the rail as a fixed-width left column

The vertical rail communicates depth of access — the user is logged into a system, not browsing a site. Its dark navy blends seamlessly with the page background; only the gold active accent breaks the surface.

### Character Presentation

Portraits are present but not dominant. They appear as compact rounded-rectangular thumbnails beside names. On profile pages, the portrait is smaller relative to the information hierarchy — the role, ideology data, and voting record are as prominent as the face. The assembly chamber seat map shows portraits as small avatars within a structured grid layout.

**Concept B framing:** Avatar-style portraits, 4px radius, clean edge, minimal decoration. Consistent scale across the UI — portraits are identity markers, not artistic centerpieces.

**Concept B is the best fit for:** Players who want to manage a political career efficiently; spreadsheet/strategy players; players motivated by systems mastery.

### Iconography

Medium-weight filled icons (Phosphor Icons "Regular" weight or similar). Slightly more visible than Concept A's thin strokes — clearer affordance at small sizes in dense layouts.

### Data Visualization

Concept B leans hardest into data viz. Charts are clean and information-dense. The polling dashboard resembles a financial data dashboard — multiple line charts, filters, comparison modes. Vote tallies use precise bar charts with percentage labels. The seat composition donut chart has clear segment labels.

Color encoding follows the institution palette: party colors as assigned, with consistent success/warning/error semantics for status values.

### Artistic Identity

Concept B references: GOV.UK Design System, Estonian X-Road digital government UI, FEC.gov (what it aspires to be), Swiss Re's data dashboards, parliamentary monitoring tools (TheyWorkForYou, OpenParliament.ca). The game is positioned as a simulation of *operating* government, not just observing it.

---

## Concept C — Character

**Prototype:** `prototypes/concept-c-character/`

### Core Idea

Political life is personal. The characters — their faces, their relationships, their ambitions — are the centre of everything. This concept treats Lorsain Online as a **political drama** as much as a simulation. The UI has two distinct zones: a dark charcoal chrome layer (masthead, navigation, identity display) where the player's own character identity is always present, and a soft paper content area where the game world unfolds. The contrast between chrome and paper is itself expressive — you are both player and protagonist.

### Palette

**Chrome / Nav zone** (masthead and character rail):

| Role | Value | Notes |
|---|---|---|
| Chrome background | `#18181f` | Charcoal — cool-dark nav zone |
| Chrome-2 | `#1f1f28` | Slightly elevated within chrome |
| Chrome rule | `rgba(255,255,255,0.08)` | Barely-there divider |
| Chrome muted text | `#6868a0` | Purple-grey — receded in dark |
| Chrome ink | `#d8d4f0` | Lavender-white — primary text in chrome |

**Paper / Content zone** (page body):

| Role | Value | Notes |
|---|---|---|
| Paper background | `#f5f3ee` | Soft off-white — content zone base |
| Paper-2 | `#ffffff` | Card and panel surface |
| Paper-3 | `#eeece6` | Recessed / sunken surface |
| Ink (primary text) | `#1e1e28` | Near-black, cool cast |
| Ink-2 (secondary) | `#3a3a4a` | Dark grey |
| Muted text | `#6e6e82` | Medium grey |
| Subtle text | `#9898b2` | Receded / metadata |
| Rule / Border | `#dddbd4` | Cool light grey |
| Rule mid | `#c8c6be` | Stronger rule |

**Accent (violet-blue):**

| Role | Value | Notes |
|---|---|---|
| Violet / Accent | `#4350d4` | Violet-blue — links, active states |
| Violet-2 | `#5565e8` | Brighter hover state |
| Violet light | `#eceeff` | Tinted background for accent context |
| Violet mid | `#c8cbf8` | Active nav text in chrome zone |
| Forest | `#2d7a4f` | Approval / aye vote |
| Forest light | `#e8f4ec` | Tinted background for pass context |
| Warning | `#c47000` | Caution / abstain |
| Danger | `#c0392b` | Opposition / no vote |

**Mode note:** Concept C is not purely dark. The body layout has a **charcoal chrome masthead** (the character identity bar) over a **soft paper content area** — the main page body is light. The split is a deliberate design choice: chrome for identity and navigation, paper for information.

### Typography

**Primary:** Space Grotesk (all weights — the singular typeface of Concept C)
- Used for: Everything in the chrome zone (identity block, nav links, stat pills, masthead); page headings, card headers, stat values, section labels, body text — Space Grotesk handles all roles in the content area too
- Weight: Light 300, Regular 400, Medium 500, SemiBold 600, Bold 700
- Rendering: Slightly quirky geometry with a strong technological character — grounded but expressive; `−0.025em` to `−0.03em` on headings for crispness

**Prose:** Lora
- Used for: Extended body prose where literary rhythm matters (biographical descriptions, news summaries, legislative context); italic for pull-quotes
- Weight: Regular 400, SemiBold 600; Italic 400

**Type hierarchy:**
```
EYEBROW / LABEL        Space Grotesk · 0.65rem · 700 · 0.16em tracking · Uppercase · violet
Page H1                Space Grotesk · clamp(1.6rem, 2.8vw, 2.4rem) · 700 · −0.025em
Section H2             Space Grotesk · 1rem · 600 · −0.01em
Stat values            Space Grotesk · 2.2rem · 700 · −0.03em
Body text              Space Grotesk · 0.84rem · 400 · 1.55 lh
Secondary text         Space Grotesk · 0.84rem · 300
Nav links (masthead)   Space Grotesk · 0.78rem · 500 · 0.01em
Identity name          Space Grotesk · 0.9rem · 600
Prose sections         Lora · 400 · 1.6 lh
```

### Layout Philosophy

Portrait-driven composition. Wherever characters appear, their portraits take significant visual real estate. The home screen hero might feature the player's own portrait against a dramatic backdrop. Party pages show the leader's portrait prominently. The assembly chamber is a gallery of faces as much as a data display.

Cards are more "theatrical" — wider, with atmospheric background treatments behind key information. The paper zone uses generous whitespace; the chrome zone is dense and identity-focused.

**Home screen layout in Concept C:**
```
┌────────────────────────────────────────────────────────────────┐
│  [PORTRAIT, large]  "Welcome back, Minister Chen"              │
│                     Labour · Home Secretary · Turn 14          │
│                     ━━━━━━━━━━━━━━━━━━━━━━━━━━                 │
│                     [ACTION: 2 decisions pending]              │
├──────────────────┬─────────────────────────────────────────────┤
│  CHARACTERS IN   │  THE POLITICAL WORLD                        │
│  THE NEWS        │  "Parliament convenes for autumn session"   │
│  [port] Name     │                                             │
│  [port] Name     │  [ATMOSPHERE: status of key institutions]   │
│  [port] Name     │                                             │
└──────────────────┴─────────────────────────────────────────────┘
```

### Navigation

Concept C uses a **sticky character identity masthead** (`.c-masthead`), not a sidebar rail:

- **Identity block** on the far left: player-character avatar (40px circle with violet party-badge pip) + name in `0.9rem · 600` Space Grotesk + role/party tag below — the player's persona is always present in the chrome bar
- **Stat pills** centre-left: rounded pill components (`border-radius: 20px`, `rgba(255,255,255,0.05)` background) showing current key stats at a glance
- **Section nav links** in the remaining horizontal space: `0.78rem · 500` weight · muted at rest; active state: `var(--violet-mid)` text + 2px violet bottom-border
- **Actions** pushed to the far right: back-link, session label
- Masthead height: `64px`; background `var(--chrome)` `#18181f`; `1px` bottom rule `rgba(255,255,255,0.08)`

The masthead is the defining structural element of Concept C. The player never loses their identity — it is always visible in the chrome bar above the content. The nav grammar is horizontal, like Concept A, but the identity block and stat pills above the links are what distinguish it: this nav bar says *who you are*, not just *where you are*.

### Character Presentation

Portraits are the centerpiece of Concept C. The portrait compositor (see [PORTRAIT_SYSTEM_DESIGN.md](./PORTRAIT_SYSTEM_DESIGN.md)) is designed to produce images that look extraordinary in Concept C's framing.

**Portrait frames in Concept C:**
- Ornate rectangular frame with subtle inlaid corner treatment
- Name plate below in Space Grotesk type
- Party color accent stripe on the frame edge
- Large portrait size on profile pages (nearly full-width on mobile)

The assembly chamber in Concept C is the most visually dramatic screen — a full hemicycle diagram where each seat shows a character portrait in its framed variant, creating a gallery effect. Live voting updates cause portraits to glow in Aye/No colors.

**Concept C is the best fit for:** Roleplayers; players motivated by narrative and character relationships; Crusader Kings / The Sims crossover audience; players who want to feel like a character in a political drama.

### Iconography

Custom or semi-custom icons with a heavier, more decorative weight. Phosphor Icons "Bold" or "Fill" weight, with selective violet tinting (`#4350d4`) for key action icons. Navigation icons could be lightly stylized — a slight hand-drawn quality.

### Data Visualization

Data viz in Concept C is more atmospheric and less dense than B. Charts use violet-blue (`#4350d4`) and party colors as primary encoding colors, rendered on the soft paper background. Polling charts have a dramatic quality — broad area charts with glow effects on key lines. The seat map is more artistic — portraits in the hemicycle, with party color fills rather than pure data representation.

The swap: Concept C sacrifices data density for atmosphere. Players who need raw data can access it, but it's not the face of the game.

### Artistic Identity

Concept C references: Crusader Kings III (Paradox), Dwarf Fortress (Adventure mode UI concepts), Telltale Games UI, HBO's political drama aesthetics (Succession, The West Wing), Downton Abbey visual language, Cabinet of Curiosities illustration style. The game is positioned as *interactive political fiction* at least as much as a strategy simulator.

---

## Compositional Comparison

The fundamental difference between concepts is not palette — it is **compositional grammar**:

| Dimension | Concept A: Editorial | Concept B: Institutional | Concept C: Character |
|---|---|---|---|
| **What fills the frame?** | Typography and layout grid | Tables, forms, structured data | Portraits and atmosphere |
| **Information density** | Medium-high | High | Medium |
| **Screen metaphor** | Contemporary editorial workbench | Parliamentary operations console | Character identity masthead + paper content |
| **Political tone** | Journalism about politics | Operating government | Living as a politician |
| **Player motivation served** | Observer / analyst | Systems master | Roleplayer / storyteller |
| **Portrait role** | Supporting element | Compact identity marker | Hero element |
| **Background** | Cool slate off-white (light-primary) | Deep navy (dark-primary) | Split: charcoal chrome nav / soft paper content |
| **Motion language** | Minimal, editorial transitions | Clean, functional | Atmospheric, theatrical |
| **Reference games** | Factorio (data), Zachtronics | Dwarf Fortress (management), Civic games | Crusader Kings III, Bitlife, 80 Days |
| **Risk** | May feel dry / static for casual players | May feel like enterprise software | May feel too niche / RPG-coded |
| **Upside** | Highest credibility signal | Clearest functional clarity | Highest emotional engagement |

---

## Hybrid Considerations

The review may conclude that no single concept is correct as-is. Likely hybrid paths:

**A + B:** Editorial typography on an institutional grid. The broadsheet type hierarchy (Concept A) on the cooler, denser layout grid (Concept B). Portraits in between.

**A + C:** Editorial background with character-forward portrait treatment. Warm newsprint base with large portraits. The drama of C without the dark background.

**B + C:** Institutional functional clarity with character-driven home screen. Portrait-heavy personal views, dense institutional views. This is effectively "clean daytime / dramatic nighttime" depending on context.

Any hybrid requires a **single token set** to be derived from the blend. The token architecture (see [DESIGN_SYSTEM_SPEC.md](./DESIGN_SYSTEM_SPEC.md)) supports this — the token names are stable, only the values change.

---

## Prototype Contents

Each prototype directory contains:

```
prototypes/
├── concept-a-editorial/
│   ├── index.html          — Home screen mockup (static)
│   ├── assembly.html       — Assembly chamber mockup
│   ├── profile.html        — Character profile mockup
│   ├── tokens-a.css        — Provisional token set A
│   └── README.md           — Concept notes and design rationale
│
├── concept-b-institutional/
│   ├── index.html
│   ├── assembly.html
│   ├── profile.html
│   ├── tokens-b.css        — Provisional token set B
│   └── README.md
│
└── concept-c-character/
    ├── index.html
    ├── assembly.html
    ├── profile.html
    ├── tokens-c.css        — Provisional token set C
    └── README.md
```

> **Note:** Prototype directories may not yet exist on disk if this document is being written ahead of prototype construction. Create them as the Phase 0 visual work proceeds.

---

## Open Questions

See [OPEN_DESIGN_DECISIONS.md](./OPEN_DESIGN_DECISIONS.md). Key visual direction open items:

- **Which concept to pursue?** — The primary decision. All concept-dependent token and component decisions block on this.
- **Hybrid or pure direction?** — If a hybrid, which axes to blend?
- **Dark mode priority:** Concept C is dark-primary. If chosen, is light mode a full priority or a later addition?
- **Portrait system integration:** Which concept's framing looks best with the portrait layer compositor? (Likely C, but needs prototype validation)
- **Mobile-first vs desktop-first per concept:** Concept B adapts most naturally to mobile; Concept C's atmosphere may suffer most on small screens.
- **Typographic licensing:** Confirm all display fonts are licensable for web use at expected traffic levels.
