# Concept D — Contemporary Political Strategy

**Synthesis concept combining the strongest elements of A, B, and C.**

## Design Philosophy

Concept D is *not* a recolour. It is a coherent original shell built on three weighted influences:

| Influence | Weight | What it contributes |
|-----------|--------|---------------------|
| Concept A — Editorial | ~60% | Source Serif 4 / Source Sans 3, stone/paper palette (#f4f3ef family), ink text, ONE teal accent (#0a7a7a), hairline rules, editorial information density |
| Concept B — Institutional | ~25% | Assembly hemicycle as the **dominant stage-like visual** in assembly.html; dark dramatic container; floor arc |
| Concept C — Character | ~15% | Persistent compact player identity pill in every nav; relationship bars; multiplayer status strip |

The result is an interface that reads like a parliamentary newspaper — dense but clear, structured by rules and typography — while keeping the chamber as a ceremonial centrepiece and always reminding you whose shoes you're in.

## Screens

| File | Description |
|------|-------------|
| `index.html` | **Home** — Action-oriented agenda inbox: whip vote, DM negotiation, endorsement, campaign stop. No KPI strips. |
| `assembly.html` | **Assembly** — Large hemicycle stage (700×390px) dominates above the fold. Bill vote meter, party positions with whip estimates, amendment negotiation. |
| `profile.html` | **Profile** — Human player: CSS/SVG faux photograph in frame. NPC examples: initials discs on party-tinted backgrounds. Relationship bars. Interaction controls. |
| `party.html` | **Party** — Labour org chart, Reform Labour caucus (highlighted, player's caucus), Labour Mainstream. Committee memberships. Whip pressure status. |
| `elections.html` | **Elections** — All 21 provinces/districts (FDV + P01–P20), all 48 STV districts (C001–C048) grouped by plurality province. Seat projections with ranges (imperfect info). Recent polls. Districts may cross province boundaries. |
| `messages.html` | **Messages** — Inbox + thread pane. Active negotiation with Delia Vasant (CR) about amendment deal. Three-line whip communication from R. Orloff. |
| `create.html` | **Create Character** — Multi-step wizard. Portrait crop/zoom UI mock. NPC fallback option. Background selection with gameplay implications. |

## Technical

- **Fonts**: Source Serif 4 + Source Sans 3 downloaded as local WOFF2 into `fonts/`. No CDN imports in CSS.
- **Palette**: Stone/paper neutrals with ONE teal accent. No colour confusion.
- **Mobile-first**: All flex/grid children have `min-width:0`. Tables in overflow wrappers. Hemicycle SVG uses `max-width:100%`. Nav links scroll horizontally on tablet. No fixed widths >390px.
- **Hemicycle**: Reuses `../shared/chamber.js`. Canon party data with correct colours and seat counts (420 total).
- **Canon**: Elena Marik, LAB, C006 · Aurel (P09), Reform Labour caucus. 420-seat National Assembly. 21 provinces/districts (FDV + P01–P20). 48 STV districts C001–C048. 7 parties as specified.

## Multiplayer Scenario

The active scenario demonstrates imperfect-information multiplayer:
- Delia Vasant (CR, human player) is negotiating a cross-party amendment deal
- Renata Orloff (NPC Chief Whip) is applying three-line whip pressure
- Lena Fors (GRN, human player) is canvassing the same constituency
- Tobias Wren (RL, human player) is an uncertain swing vote
- Vote outcomes show ranges ("118–130"), never hidden trait scores
