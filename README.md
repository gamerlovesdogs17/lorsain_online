# Lorsain Online

Persistent browser-based multiplayer political simulation set in the fictional world of Lorsain, initially focusing on the Republic of Terena.

Players control individual politicians in a shared world with other human players and autonomous NPCs.

## Status

**Phase 1 — Playable foundation (in progress).**  
Concept D (*Contemporary Political Strategy*) is the **approved** visual foundation. Launch cut: Phase 1 + Phase 2 MVP. Repository is private; license is proprietary.

See [`docs/PHASE1_DEVELOPMENT_LOG.md`](docs/PHASE1_DEVELOPMENT_LOG.md) for implementation progress, corrections tracker, and known blockers.

## Monorepo

```
apps/web          Next.js 15 App Router (player UI + API routes)
apps/sim-worker   Simulation tick worker (stub)
packages/types    Shared Zod schemas
packages/content  Canonical Terena JSON + accessors
packages/db       Drizzle schema, migrations, seed
packages/sim-core Server-side simulation helpers
prototypes/       Archived visual concepts (Concept D = visual spec)
docs/             Phase 0 planning + Phase 1 log
```

### Local development

```bash
pnpm install
# Start PostgreSQL 16 (docker compose up -d when Docker is available)
cp .env.example .env
pnpm db:migrate
pnpm seed
pnpm dev
```

Tests: `pnpm test` (or `pnpm --filter @lorsain/content test`, etc.)

## Documents

Planning lives in [`docs/`](docs/). Key entry points:

| Document | Purpose |
|---|---|
| [PHASE1_DEVELOPMENT_LOG.md](docs/PHASE1_DEVELOPMENT_LOG.md) | Live Phase 1 progress |
| [PROJECT_MASTER_BIBLE.md](docs/PROJECT_MASTER_BIBLE.md) | Project canon and principles |
| [IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md) | Vertical-slice phases |
| [OPEN_DESIGN_DECISIONS.md](docs/OPEN_DESIGN_DECISIONS.md) | Resolved and open decisions |
| [DESIGN_SYSTEM_SPEC.md](docs/DESIGN_SYSTEM_SPEC.md) | Design-system tokens |
| [DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) | PostgreSQL schema |
| [SECURITY_AND_MODERATION.md](docs/SECURITY_AND_MODERATION.md) | Auth and moderation |
| [PORTRAIT_SYSTEM_DESIGN.md](docs/PORTRAIT_SYSTEM_DESIGN.md) | Player portraits / default NPC portraits |

## Visual prototypes

Open [`prototypes/index.html`](prototypes/index.html) in a browser. Concept D under `prototypes/concept-d/` is the **visual specification** for production — not production code to copy.

## Canon notes

- Geography: **21** units (20 provinces + Federal District), **48** STV constituencies, **420** Assembly seats.
- The Concept D prototype’s simplified 10-province map is **non-canonical** and must not ship in production.

## License

Proprietary — all rights reserved (`UNLICENSED`). See [`LICENSE`](LICENSE).
