# Lorsain Online

Persistent browser-based multiplayer political simulation set in the fictional world of Lorsain, initially focusing on the Republic of Terena.

Players control individual politicians in a shared world with other human players and autonomous NPCs.

## Status

**Phase 0 — Discovery and planning.** This repository currently contains planning deliverables and interactive visual concept prototypes. Production application code has not been scaffolded yet.

## Documents

All Phase 0 planning lives in [`docs/`](docs/):

| Document | Purpose |
|---|---|
| [PROJECT_MASTER_BIBLE.md](docs/PROJECT_MASTER_BIBLE.md) | Project canon, principles, and document map |
| [MULTIPLAYER_GAME_DESIGN.md](docs/MULTIPLAYER_GAME_DESIGN.md) | Core multiplayer gameplay design |
| [LEGACY_REUSE_AUDIT.md](docs/LEGACY_REUSE_AUDIT.md) | What to preserve from the original Lorsain project |
| [REFERENCE_GAME_STUDY.md](docs/REFERENCE_GAME_STUDY.md) | Multiplayer political game reference study |
| [VISUAL_REFERENCE_STUDY.md](docs/VISUAL_REFERENCE_STUDY.md) | Visual / IA reference study |
| [VISUAL_DESIGN_CONCEPTS.md](docs/VISUAL_DESIGN_CONCEPTS.md) | Three alternative visual directions |
| [DESIGN_SYSTEM_SPEC.md](docs/DESIGN_SYSTEM_SPEC.md) | Design-system tokens and components |
| [UX_ARCHITECTURE.md](docs/UX_ARCHITECTURE.md) | Navigation and interaction architecture |
| [SCREEN_INVENTORY.md](docs/SCREEN_INVENTORY.md) | Screen catalog and phase mapping |
| [PORTRAIT_SYSTEM_DESIGN.md](docs/PORTRAIT_SYSTEM_DESIGN.md) | Player uploads and NPC placeholders |
| [PERFORMANCE_AND_BANDWIDTH_SPEC.md](docs/PERFORMANCE_AND_BANDWIDTH_SPEC.md) | Bandwidth and performance budgets |
| [TECHNICAL_ARCHITECTURE.md](docs/TECHNICAL_ARCHITECTURE.md) | Recommended stack and system design |
| [DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) | PostgreSQL schema approach |
| [TURN_ENGINE_DESIGN.md](docs/TURN_ENGINE_DESIGN.md) | Time progression and simulation worker |
| [SECURITY_AND_MODERATION.md](docs/SECURITY_AND_MODERATION.md) | Auth, anti-cheat, moderation |
| [HOSTING_AND_COST_MODEL.md](docs/HOSTING_AND_COST_MODEL.md) | Hosting and cost estimates |
| [IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md) | Vertical-slice phases |
| [TESTING_STRATEGY.md](docs/TESTING_STRATEGY.md) | Automated testing strategy |
| [VISUAL_QA_STRATEGY.md](docs/VISUAL_QA_STRATEGY.md) | Screenshot and visual QA |
| [PERFORMANCE_QA_STRATEGY.md](docs/PERFORMANCE_QA_STRATEGY.md) | Network and performance QA |
| [OPEN_DESIGN_DECISIONS.md](docs/OPEN_DESIGN_DECISIONS.md) | Decisions awaiting review |

## Visual prototypes

Open [`prototypes/index.html`](prototypes/index.html) in a browser.

**Provisional direction:** [Concept D — Contemporary Political Strategy](prototypes/concept-d/) (synthesis of A/B/C). Review packet: [`docs/CONCEPT_D_REVIEW.md`](docs/CONCEPT_D_REVIEW.md). Screenshots: [`docs/qa/concept-d/`](docs/qa/concept-d/).

Archived explorations:

1. Concept A — Contemporary editorial politics  
2. Concept B — Immersive institutional strategy  
3. Concept C — Modern character-centric political simulation  

Concept D screens: Agenda, Assembly, Profile, Party, Elections, Messages, Character creation.  
**Phase 1 production is blocked until Concept D is approved.**

## Relationship to the original project

The original single-player Lorsain repository remains the source of worldbuilding, canonical data, electoral mathematics, and simulation concepts. This project is a ground-up multiplayer rebuild, not a frontend redesign or architectural continuation of that app.

## License

To be determined before public release. Third-party reference games and their assets are not copied here.
