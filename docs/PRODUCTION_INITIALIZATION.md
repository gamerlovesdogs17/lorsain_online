# Production Initialization — Lorsain Online

> Phase 5A · Stakeholder-friendly ops guide  
> Related: [NPC_POPULATION_MANAGEMENT.md](NPC_POPULATION_MANAGEMENT.md) · [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md) · `WORLD_CONFIG.population`

This document explains how to bring up an **empty production database** with the canonical Terena world — without QA accounts, test politicians, messages, or bills.

**Constraints (current phase):** do not purchase hosting, deploy publicly, or invite external testers until stakeholders approve. This guide is for local/staging rehearsal and future closed-beta ops.

---

## What “initialized” means

A world is ready when `world_state.metadata.worldInitialized === true`.

That flag is set by:

| Command | Who uses it | QA fixtures? |
|---|---|---|
| **`pnpm prod:init`** | Production / closed-beta empty DB | **Never** |
| `pnpm db:seed` | Local developers only | Yes (disposable QA NPCs) |

The sim-worker **refuses to advance the calendar** until the world is initialized. It logs a clear warning and waits.

---

## What production init creates

On first run against an uninitialized database, `pnpm prod:init` seeds:

1. **Geography** — provinces and constituencies  
2. **Parties and factions** — canonical party roster  
3. **NPC politicians** — soft target **~530** active figures (`WORLD_CONFIG.population.softActiveTarget`)  
4. **National Assembly** — 420 seats and officeholders from the 2026 STV result  
5. **Executive** — President and Speaker offices/holders, ministerial portfolios, starting presidential term  
6. **Calendar / simulation state** — scenario start date, tick index 0, soft-target metadata  

It does **not** create:

- Player accounts or invite tokens  
- QA / test usernames  
- Disposable “(QA)” politicians  
- Sample bills, messages, or election fixtures  

If QA fixtures are already present (for example after a local `pnpm db:seed`), **`prod:init` refuses** and exits non-zero — use a clean database instead of mixing paths.

**Humans never become NPCs.** Population rules from Phase 4 remain in force after init.

---

## Safe order of operations (migration race avoidance)

Web and worker processes must **not** race to migrate or seed.

Use a **single preDeploy (or boot) step** that finishes before either process starts.

On Render (`render.yaml`), the **web** service `preDeployCommand` runs:

```text
1. pnpm install --frozen-lockfile --prod=false
2. node scripts/db-migrate.mjs   ← apply schema once
3. pnpm prod:init                ← idempotent; no-op if already initialized
```

Then web and sim-worker start. The worker never migrates or seeds; it waits/retries until `worldInitialized` is true.

Do **not** run `pnpm db:seed` in production.

### Why this matters

- If web and worker each run migrations on start, concurrent DDL can fail or leave half-applied schema.  
- If the worker starts before init, it correctly **refuses to advance**, but elections/commands also wait — better to init first.  
- `prod:init` is **idempotent**: a second run sees `worldInitialized` and exits as a no-op. Safe to include in every deploy pipeline after migrate.

### Anti-patterns

- Do not run `pnpm db:seed` in production (refuses unless `ALLOW_QA_SEED_IN_PROD=true`, which you should not set).  
- Do not start multiple migrators in parallel.  
- Do not rely on the worker or web app to create the world.

---

## How to verify empty-DB init

Use a **fresh** database (not your local QA/dev DB).

```bash
# 1. Migrations
pnpm db:migrate

# 2. First init — should seed ~530 figures
pnpm prod:init
# or: node scripts/prod-init.mjs

# 3. Second init — must be a no-op
pnpm prod:init

# 4. Integrity tests (with DATABASE_URL pointing at that DB)
pnpm --filter @lorsain/db exec vitest run src/seed/production-init.integrity.test.ts
```

**Expect:**

- First run logs seeding and `Production init complete` with active figures near **530**  
- Second run logs `world already initialized — no-op`  
- No accounts with usernames like `qa_*` / `test_*` from init  
- No politicians with `canon_seed_id` like `QA_%`  
- `humansInReserve === 0` and human→NPC conversion still forbidden  

---

## Worker behaviour after init

Once initialized, the sim-worker:

- Advances the calendar only on the scheduled daily tick (or authorized manual ticks in non-prod)  
- Runs **inactivity notice** after `inactivityNoticeRealDays` (**7**) without login  
- Runs **inactivity retirement** after `inactivityRetirementRealDays` (**30**) — retires the human character and restores a reserve NPC (never flips a human to NPC)  
- Excludes **reserve** NPCs from election candidacy, cabinet appointment, and NPC simulation picks  

---

## Code map

| Piece | Location |
|---|---|
| Production init | `packages/db/src/seed/production-init.ts` |
| Shared canon seed | `packages/db/src/seed/canon-world.ts` |
| Dev/QA seed (separate) | `packages/db/src/seed/index.ts` + `qa-fixtures.ts` |
| CLI | `scripts/prod-init.mjs` → `pnpm prod:init` |
| Migrations | `pnpm db:migrate` → `scripts/db-migrate.mjs` |
| Worker guards | `apps/sim-worker/src/index.ts` |
| Integrity test | `packages/db/src/seed/production-init.integrity.test.ts` |

---

## Stakeholder checklist (closed beta later)

- [ ] Single migrate + `prod:init` in the deploy/preDeploy path  
- [ ] Confirm soft active population ≈ 530 after first init  
- [ ] Confirm no QA fixtures in the production world  
- [ ] Confirm worker starts only after init (or safely idles until init)  
- [ ] Invite-only registration policy still applies (no public signup assumed here)  
