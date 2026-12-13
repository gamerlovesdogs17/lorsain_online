# Phase 9A — Architecture comparison

## Lorsain (Phase 8)

```
Browser (Next apps/web)
  → API routes / RSC
  → @lorsain/db services (Postgres/Drizzle)
  → packages/content + sim-core (rules/content)
Worker (apps/sim-worker)
  → hourly tick; pause / awaiting_launch gates
  → monthly calendar + action replenishment
```

**Strengths:** Authoritative Postgres state; strong competitive integrity tests; Terena-specific constitution; calibrated history; ownership DB trigger; pause semantics.

**Weaknesses:** Monolithic services harder to headless-reuse; NPC autonomy shallow vs AHD NPP stack; engagement between elections thinner; fewer portable pure rules modules.

## AHD

```
Browser (Next src/app)
  → 1500+ API routes, Zod, JWT
  → MongoDB
  → src/lib/** domain modules + rules.ts
Worker / cron
  → simulation/engine ordered phases
Headless
  → scripts/sim worldsim planner/runner
```

**Strengths:** Extreme domain coverage; NPP autonomy depth; headless sim; rules portability; mature campaign/economy/news surfaces.

**Weaknesses / fit risks:** Mongo vs Postgres; US/multi-country assumptions; enormous surface area; PolyForm NC limits future commercial use of imported code.

## Integration strategy

1. Keep Postgres + Drizzle as system of record.
2. For imports: extract **pure rules** and decision functions; re-host against Lorsain types.
3. Prefer new `packages/sim-core` or `packages/db/src/rules/*` modules over copying Mongo repositories.
4. Borrow turn-phase / worldsim **orchestration patterns**, not the entire AHD engine binary.
5. Never let NPP/autonomy code mutate human-owned politicians (`is_npc` trigger remains).
