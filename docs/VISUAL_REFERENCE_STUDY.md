# Visual Reference Study — Lorsain Online Phase 0

**Purpose:** IA and visual design lessons from reference games and editorial media to inform the online UI.  
**Scope:** Power Play USA, Battle for the Hill, A House Divided; Suzerain, CK3, Citizen Sleeper; election broadcasts; editorial design. Original Lorsain UI lessons included.  
**Related:** [LEGACY_REUSE_AUDIT.md](./LEGACY_REUSE_AUDIT.md) · [REFERENCE_GAME_STUDY.md](./REFERENCE_GAME_STUDY.md)

---

## Foundational Principle: Characters and Institutions First

Lorsain Online is not a strategy simulator that happens to have political flavoring — it is a character-driven political drama. Every visual and IA decision must serve this:

> **Characters and institutions outrank KPI strips.**

This is the central rule established in the legacy project's `political-realism.md` and must be carried forward. A screen that shows an economist's chart of inflation indices before showing which minister is under fire for it has the wrong hierarchy. The visual audit below is filtered through this principle.

---

## 1. Power Play USA — IA and Visual Lessons

### What PPUSA Gets Right

**Persistent politician identity.** The player's character appears in the UI header on every screen — name, party color, current office, district. The character is never absent. This grounds every piece of information in a personal political context.

**Adopt:** A persistent player identity panel (name, portrait, office/party, current in-game date) anchored in the shell, visible across all screens. This maps directly to the `identity-plaque` in the legacy shell.

**Constituency and place attachment.** PPUSA's maps are always oriented around the player's home state/district. Economic data, election results, and campaign coverage default to the player's region before showing national context.

**Adopt:** Default map views to the player's home province. Personalize institutional data to the player's role — an Assembly member's default Assembly view is their delegation and their bills, not the full 420-seat chamber.

**Voting record transparency.** PPUSA shows each politician's full voting history, party-line alignment score, and cross-aisle votes. This is diegetically appropriate and creates accountability.

**Adopt:** Voting record as a first-class data type, displayed on politician dossiers, bill pages, and party pages. The legacy `HistoryScreen` and archive system support this.

### What PPUSA Gets Wrong

**Dashboard residue.** PPUSA's main screens accumulate KPI tables and percentage readouts that look like a business intelligence dashboard. Numbers are not scarce — they are the first thing shown, before any political narrative. This is the specific failure mode the legacy project's `political-realism.md` identified as "SaaS dashboard."

**Avoid:** Leading with numeric tables. Economic screens show indices first, characters and situations second. Election screens show horse-race polling before naming the candidates. This inverts the correct hierarchy.

**Competing visual hierarchies.** PPUSA has accumulated visual styles across its long life: old-web table layouts, Bootstrap cards, newer CSS redesigns, and legacy elements that survived multiple rebuilds. The result is a UI with no consistent visual voice.

**Avoid:** Incremental CSS redesigns that layer on top of existing styles without full replacement. The lesson here directly reinforces the legacy project's decision to quarantine `legacy.css` and enforce a single `shell realism` class. See [LEGACY_REUSE_AUDIT.md § CSS Archaeology](./LEGACY_REUSE_AUDIT.md).

**No place centerpieces.** PPUSA screens are entirely informational — lists of politicians, tables of votes, charts of economics. There is no diegetic sense of *being somewhere* (a chamber, an office, a campaign war room). The game has no spatial grammar.

**Avoid:** Screenful layouts with no environmental anchor. Every primary screen in Lorsain Online must have a place centerpiece that communicates where the player is politically and spatially.

---

## 2. Battle for the Hill — IA and Visual Lessons

### What BftH Gets Right

**Compact institutional summary pages.** BftH's party pages, member profiles, and bill summaries are models of information density without clutter. Each entity page has: a header with identity (name, party chip, office), a primary status strip (seats, leader, recent activity), and a secondary section for detail (voting history, platform, relationships).

**Adopt:** This three-layer entity page structure for every entity in Lorsain Online:
1. **Identity header** — name, portrait, role/party chip, key status
2. **Primary surface** — most actionable or time-sensitive information (pending decisions, current status, relationships to player)
3. **Detail drawer/tab** — historical record, full fact sheet, procedural history

**Responsive layout discipline.** BftH's pages scale cleanly from desktop to tablet without layout collapse. The primary action is always reachable without horizontal scroll.

**Adopt:** Mobile-first layout constraints: primary action (vote, file, campaign, message) must be reachable at minimum 390px width. Secondary information collapses into drawers on narrow viewports.

**Legislature stage indicators.** BftH clearly marks where a bill is in its lifecycle with a visual progress indicator (reading stage → committee → floor → vote → outcome). This is the most useful thing on a bill page and it appears at the top.

**Adopt:** A procedural stage indicator (not a progress bar — a named-stage indicator) on every bill, election, nomination, court case, and treaty. The stage should be the first thing visible and color-coded by urgency (active stage that requires player action = brass/warm; completed = muted; blocked = signal).

### What BftH Gets Wrong

**Generic game UI chrome.** BftH's visual identity reads as a standard React-component-library political website rather than a diegetically grounded political world. Buttons are generic. The color palette is blue-and-white institutional. There is no sense of place.

**Avoid:** Generic institutional web UI for Lorsain Online. The design language must be specifically Terena's: charcoal/midnight-slate environment, brass/parchment/glass materials, Fraunces for display, Sora for UI. See the Political Realism token system.

**Legislature-only depth.** BftH is deep on bills and shallow on everything else. When a user navigates to the economy or foreign affairs section, the content is thin.

**Avoid:** Uneven depth across institutions. Lorsain Online's value proposition is the full institutional stack. Every institution must have comparable design investment — courts, executive, economy, foreign affairs, provinces, parties — not just legislature.

---

## 3. A House Divided — IA and Visual Lessons

### What AHD Gets Right

**Procedural stage as navigation model.** AHD's UI organizes information around *what is happening right now* in the parliamentary process, not around institutional categories. The home screen shows the current procedural stage of the legislature (what bills are up, what votes are imminent), not a directory of all bills ever filed.

**Adopt:** A session-state-first home screen. The home screen is not a news feed or a KPI dashboard — it is a *what requires my attention right now* surface. Upcoming votes, pending decisions, campaign windows closing, nominations to file. This maps directly to the legacy political inbox / attention drawer, elevated from a drawer to the primary home surface.

**Clean procedural typography.** AHD uses clean, legible typography for parliamentary procedure — motions, readings, divisions. Text is the primary medium; it is set with care.

**Adopt:** Typography as a primary design material. Bill titles, constitutional provisions, court case questions, and treaty texts are displayed with editorial care — not in monospaced code blocks or cramped table cells.

**Public voting record.** AHD shows every politician's vote on every division, publicly, with the party recommendation visible alongside the actual vote. Deviations from the whip are visually flagged.

**Adopt:** This exact display for assembly votes. It is diegetically correct (votes in parliamentary systems are public records) and creates the narrative texture of political accountability.

### What AHD Gets Wrong

**Low visual investment in place.** Like most browser-based political games, AHD has no spatial grammar. The chamber is not represented visually; the government offices are not evoked; the electoral map is functional but not immersive.

**Avoid:** Treating the UI as a database browser. Lorsain Online must maintain the place-centerpiece principle from the legacy project.

**Tables as primary display.** AHD relies heavily on HTML tables for data presentation. While legible, tables communicate nothing about relative importance, urgency, or political context.

**Avoid:** Default-to-table layouts. Use tables only where columnar comparison is the genuine user need (vote count breakdowns, seat allocations, economic indices). Use entity cards, procedural stage indicators, and narrative fragments for primary surfaces.

---

## 4. Suzerain — Visual and Narrative Lessons

Suzerain is a single-player political RPG with a distinctive diegetic UI: the player receives documents, letters, and newspapers as physical objects within the game world. Decisions are presented as desk-bound choices with visible consequences.

### What Suzerain Does Well

**Diegetic document design.** Official government documents in Suzerain have designed visual identities — letterheads, stamps, seals. A budget proposal looks like a budget proposal, not a form in a CMS. A party communication looks like a party communication.

**Adopt:** Material differentiation for document types in Lorsain Online. The legacy project established this vocabulary:

| Material | Document type |
|----------|--------------|
| Parchment | Agendas, bills, court case files, official correspondence |
| Newsprint | Media articles, press releases, election coverage |
| Glass HUD | Floating real-time data panels |
| Brass | Focus states, primary actions |

This vocabulary should be carried forward into the online client's component library. A bill in the assembly looks different from a news article, which looks different from an economic indicator panel.

**Decisions with visible weight.** Suzerain presents political decisions as documents with visible stakes — both sides are articulated, advisors are named, consequences are hinted at but not spelled out. The decision interface is not a pop-up dialog with two buttons.

**Adopt:** Decision presentation in Lorsain Online should follow this model. When a vote is pending, show: the bill title and substance, the party recommendation, the player's known relationships with the sponsor and opponents, the procedural consequence of their vote. Never show just "Yes / No" in a dialog.

### What Suzerain Does Not Provide

Suzerain is single-player and narrative-linear. Its UI patterns are for authored experiences, not emergent multiplayer simulations. The document-design and decision-weight lessons apply; the authored-narrative structure does not.

---

## 5. Crusader Kings III — Systems and IA Lessons

CK3 is a medieval political dynastic simulator — different genre, deeply relevant IA lessons for a dense political simulation.

### What CK3 Does Well

**Character relationship graph as primary surface.** CK3's character view centers relationships: opinion scores, alliance chains, claims, stressed/content/angry dispositions. Relations between characters are not footnotes — they are the primary political data.

**Adopt:** Politician relationship context on every political entity page. When viewing a bill's sponsors, show the player's relationship with each sponsor. When viewing a court nomination, show the nominee's relationships with the president, party leaders, and constitutional court justices. Relationships are the substance of political simulation.

**Event-based narrative texture.** CK3 generates narrative events (a vassal requests a favor, a rival spreads rumors, a succession crisis looms) that are displayed as illustrated modal cards with named characters, stakes, and choices. These events are the best part of the game.

**Adopt:** Turn events in Lorsain Online should be surfaced as brief narrative fragments attached to real simulation outcomes — not as a separate "events" feed disconnected from the simulation. "Foreign Minister [Name] reports that Vaskaran border exercises have intensified" should link directly to the foreign affairs screen with the relevant treaty/crisis visible. The event is not a standalone story — it is a pointer into the living simulation.

**Intrigue and hidden information.** CK3 models information asymmetry: players do not know other characters' exact opinion scores or hidden schemes. This creates political uncertainty.

**Adopt:** Imperfect information in NPC relationships. The legacy agent system already models belief records and memories; the online client should not expose NPC agent internal state to players. Poll numbers are estimates with house effects. Coalition intentions are communicated through political statements, not direct state access.

**Avoid:** CK3's density and complexity wall for new players. CK3 requires hours to understand the UI. Lorsain Online must have a legible entry surface that communicates the player's immediate situation without requiring a tutorial read.

### CK3 Map Design

CK3's map is a political map of medieval Europe rendered in a hand-illustrated style — provinces color-coded by holding, vassal chains visible, borders clear. It is used for navigation (click a province to view it), for information (see at a glance who controls what), and for military/campaign planning.

**Adopt:** Province-colored political maps for Lorsain Online's election and campaign workspaces. The legacy `PoliticalMapWorkspace` and `terena_geography.json` SVG path system is the right foundation. For the online client: province fills keyed to party control, election forecast, or economic condition; hover to show province dossier; click to navigate.

---

## 6. Citizen Sleeper — Atmosphere and Typography

Citizen Sleeper is a science fiction RPG with a distinctive editorial design language: tabletop RPG layout aesthetics, dense typographic columns, illustrated character portraits, dice mechanics presented as physical objects.

### Lessons for Lorsain Online

**Portrait as character anchor.** Citizen Sleeper places illustrated character portraits prominently and uses them consistently throughout dialogue, event cards, and relationship displays. The portrait is the character's visual identity, not an accessory.

**Adopt:** Consistent, prominent portrait use in Lorsain Online. Every politician interaction — bill sponsorship, vote record, cabinet appointment, party leadership contest — shows the relevant politician's portrait. The legacy procedural SVG compositor (see [LEGACY_REUSE_AUDIT.md § Portraits](./LEGACY_REUSE_AUDIT.md)) should evolve toward a proper editorial atlas in the online version.

**Tabletop layout grammar.** Citizen Sleeper uses a column-based layout with clear hierarchical typography — headers, body, footnotes — that reads like a printed publication. Data is embedded in context, not extracted into isolated tables.

**Adopt:** Column-based, editorially typeset layouts for bill dossiers, court case files, and political profiles. These are documents, and they should be designed as documents: `Fraunces` display, `Sora` body, hairlines as column separators.

**Subdued atmosphere with meaningful color.** Citizen Sleeper's palette is muted and atmospheric (dark, desaturated, slightly warm), with color used only for mechanical significance — dice types, status conditions, character relationships. Color carries meaning, not decoration.

**Adopt:** This exact principle for Lorsain Online. Party colors are canonical and meaningful (`partyColor()` from the legacy presentation layer). Urgency tones (brass/warm = active, signal/red = urgent, muted = inactive) carry status meaning. No decorative color. No gradient fills for style.

---

## 7. Election Broadcast Design

The reference model for Lorsain Online's election-night workspace is not the UI of a political game — it is the visual language of real election-night television broadcasts.

### Key Visual Conventions

**Results ticker as primary element.** Results come in province-by-province, seat-by-seat. The primary display is a running count with progressive confidence (declared, projected, too close to call). The national/total picture is the secondary display, not the primary.

**Adopt:** The legacy `ElectionNight` workspace logic (progressive seat count, RCV resolution, provincial breakdown) with an election-broadcast visual language: dark background, high-contrast results ticker, province-by-province incoming results, map fills updating as results arrive.

**Forecast/called color states.** Broadcasts use a strict color vocabulary: solid party color = called; lighter shade = projected; striped or gray = too close to call. This communicates confidence at a glance without requiring text reading.

**Adopt:** These color states in the Terena election-night map. The legacy electoral environment patch system supports probability distributions; map fills should reflect confidence, not just leading candidate.

**Anchor/analyst duality.** Broadcast election nights have a formal anchor (reading declared results) and an analyst (interpreting what they mean politically). This two-voice structure creates narrative texture.

**Adopt (tonally):** The election-night screen should have a news-anchor voice reading formal results and an interpretive layer (NPC media commentary) explaining the political significance. The newsprint material (`.news-realism .news-lead-story`) from the legacy CSS is the right surface for this.

**Network branding as world-building.** Real broadcasts are branded by the network — BBC, CNN, etc. For Lorsain, the election-night broadcast should be branded as a Terena media network (from `terena_media.json`) rather than generic game UI.

**Adopt:** The election-night workspace is visually a Terena broadcast — network logo, anchor desk aesthetic, Terena color palette. This is world-building and IA simultaneously.

---

## 8. Editorial Design — Print Reference

Political simulation UIs benefit from editorial print reference because print forces information hierarchy and treats typography as a design material, not a last resort.

### Relevant References

**Parliamentary Hansard / Official Records.** Official parliamentary records have a strict typographic hierarchy: bill number, title, sponsor, reading date, procedural history, text. This hierarchy is non-negotiable because it is the legal record.

**Adopt:** Use parliamentary typography conventions for bill dossiers and court case files. Bill number as kicker, title in Fraunces display, sponsor and date as metadata, provisions in Sora body. The parchment material from the legacy CSS tokens is designed for exactly this.

**Broadsheet newspaper front page.** The news screen should look like it was designed by a newspaper art director: masthead with Terena publication name, lead story given 2× typographic weight, secondary stories in columns below.

**Adopt:** The `.news-realism .news-masthead` and `.news-realism .news-lead-story` patterns from the legacy CSS are correct. The masthead should be a recognizable Terena publication (e.g., the *Valen Herald* or *Terena Tribune* from `terena_media.json`), not a generic "News" label.

**Electoral geography maps.** Broadsheet electoral maps use small multiples (province-level results in a grid) alongside a primary map. They prioritize legibility over visual complexity.

**Adopt:** A small-multiples province grid alongside the primary map in the elections screen. This allows at-a-glance comparison of province-level results without requiring users to click each province on the map.

---

## 9. Original Lorsain UI Lessons — What to Carry Forward, What to Reject

This section synthesizes the visual design lessons from the legacy single-player project. See also [LEGACY_REUSE_AUDIT.md § Frontend Audit](./LEGACY_REUSE_AUDIT.md).

### Carry Forward

**The place-centerpiece rule.** Every primary screen has an environmental anchor: the assembly chamber, the presidential office, the campaign war room, the constitutional court. This rule is non-negotiable for the online client. The stage backdrop system (`stageBackdropFor()`) is the correct model; rebuild it in the online client's layout system.

**The Political Realism palette.** Charcoal/midnight-slate environment, warm ivory/parchment instruments, restrained brass, desaturated teal/burgundy/institutional green accents, party colors canonical. This palette is defined in `tokens.css` and should be the seed for the online design system.

**Typography: Fraunces + Sora.** `Fraunces` for display (names, institutions, headlines) and `Sora` for UI (controls, tables, copy). Do not substitute. These choices are specific and correct — Fraunces has the editorial weight of a political institution; Sora has the clarity of a modern information UI.

**The five material surfaces.** Glass HUD / Parchment / Newsprint / Brass / Charcoal. These material tokens create visual differentiation between *floating real-time data* (glass), *official documents* (parchment), *media* (newsprint), *actions* (brass), and *environment* (charcoal). No new materials without strong justification.

**Primary rail + More overflow navigation model.** Six primary destinations (Home, Assembly, Party, Government, Campaign, Republic) with a More overflow for secondary institutions (Courts, Economy, Foreign, etc.) and a bottom rail for narrow viewports. This is architecturally correct for a simulation with 17+ screens.

**Role-contextual navigation.** Active office highlights the relevant screen. The player's current office is never off-screen — it is signaled in navigation at all times. Essential for a multiplayer game where different players hold different offices and need to know what they can act on.

**Entity inspector as drawer, dossier as page.** Two levels of entity detail: an in-context inspector (drawer/popover) for quick facts, and a full dossier screen (routed page) for depth. Do not collapse these into one — the inspector is for context while doing something else; the dossier is for focused investigation.

### Avoid / Reject

**Dashboard residue.** Any screen that opens with a row of KPI cards (GDP: 98.7, Employment: 99.3, Inflation: 103.8) before naming a politician or framing a political situation has reverted to dashboard thinking. The economy screen should open with "What is the economic situation facing [player's name] right now?" — not a table of indices. Indices are detail, not lead.

**Competing CSS generations.** The shell class soup history (`v3 v5 v7 final command-navy diegetic`) must never be recreated in the online project. The online CSS architecture starts clean: one design system, one shell class, no accumulating generations. When the design system changes, tokens change; selectors do not accumulate.

**Monolith shell component.** The 870-line `GameShell` that owns nav, drawers, search, inspector, briefing, attention, and month summary in one React component is not a model for the online client. It emerged from iterative single-player development. Online requires a decomposed architecture where each panel receives server state via context/subscription and renders independently.

**Hash routing for session state.** `#/screen` and `#/screen/kind/id` are single-player conveniences. Online sessions require URL-based routing that includes session ID, role context, and deep-link targets. Rebuild routing from scratch.

**Opaque card walls filling the viewport.** The historical failure mode of the legacy UI (pre-realism) was screens where every pixel was filled with an opaque card. The place centerpiece must remain visible. Glass and parchment instruments float *over* the stage, they do not obscure it.

**Equal-weight headings and uppercase everything.** A common failure in political game UIs: every heading is uppercase and bold, creating visual noise with no hierarchy. Lorsain Online must enforce typographic hierarchy — display/kicker/body/footnote — consistently.

---

## 10. Adopt vs Avoid Summary

| Source | Adopt | Avoid |
|--------|-------|-------|
| PPUSA | Persistent politician identity; constituency-first maps; voting record transparency | Dashboard KPI leads; competing CSS generations; no place centerpiece |
| BftH | Compact entity summary pages; legislature stage indicators; responsive layout discipline | Generic game UI chrome; legislature-only depth; default-to-table layouts |
| AHD | Procedural stage as navigation model; procedural typography; public voting record | Tables as primary display; no place centerpiece; low visual investment in environment |
| Suzerain | Diegetic document design; material differentiation; decisions with visible weight | Authored linear narrative structure |
| CK3 | Relationship graph as primary data; event-based narrative texture; imperfect information | Complexity wall for new players; dynasty-specific mechanics |
| Citizen Sleeper | Portrait as character anchor; tabletop editorial layout; subdued palette with meaningful color | Science fiction tone; dice mechanic UI |
| Election broadcasts | Results ticker; forecast color states; network branding as world-building | Generic game score UI |
| Editorial print | Parliamentary typography for bills/cases; broadsheet news hierarchy; small-multiples maps | Table-first data presentation |
| Legacy Lorsain | Place centerpiece; Political Realism palette; Fraunces+Sora; five material surfaces; role-contextual nav; entity inspector + dossier | Dashboard residue; CSS generation accumulation; monolith shell; hash routing; opaque card walls |

---

*Document generated for Lorsain Online Phase 0 planning. Last reviewed: December 2026.*
