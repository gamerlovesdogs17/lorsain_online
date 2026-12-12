# Testing Strategy — Lorsain Online

> **Phase 0 Planning Document**  
> Status: Draft | Last updated: December 2026  
> Related: [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) · [TURN_ENGINE_DESIGN.md](TURN_ENGINE_DESIGN.md) · [VISUAL_QA_STRATEGY.md](VISUAL_QA_STRATEGY.md) · [PERFORMANCE_QA_STRATEGY.md](PERFORMANCE_QA_STRATEGY.md) · [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md)

---

## 1. Testing Philosophy

**Tests are a first-class deliverable, not an afterthought.**

The simulation engine of Lorsain Online is deterministic rule logic that must remain correct as it accumulates dozens of contributors and years of changes. A bug in the STV election math, the NPC scoring model, or the action economy can silently distort results for every player in the world. The test suite is our guarantee.

**Four rules:**

1. **No LLM in CI.** All tests are deterministic and runnable offline. No test may depend on a live LLM API call. If an LLM is eventually used for narrative generation, its output is tested via snapshot — not by calling the LLM during CI.
2. **Fast feedback for rules; real browser for UI.** Simulation logic tests run in milliseconds (Vitest, no DOM, no DB). UI tests run in a real browser (Playwright). Integration tests run against a real database (Docker Compose).
3. **Legacy tests survive.** The test suite from the original Lorsain project (`determinism.test.ts`, `elections.hardening.test.ts`, `phase*.test.ts`) is ported into `packages/sim-core` and must pass on every commit.
4. **Determinism is a test.** Given identical seed state and identical inputs, the simulation produces identical outputs on every run, every machine, every CI runner.

---

## 2. Test Stack

| Layer | Tool | Scope |
|---|---|---|
| Unit / simulation rules | **Vitest** (native ESM, fast, Zod-friendly) | `packages/sim-core`, `packages/types` |
| React component | Vitest + React Testing Library | `apps/web` components |
| API integration | Vitest + `supertest` + Docker Postgres | `apps/web` route handlers |
| Sim worker integration | Vitest + Docker Postgres | `apps/sim-worker` tick pipeline |
| E2E browser | **Playwright** | Full user flows in real browser |
| Load / API stress | **k6** | Tick endpoint, command API |
| Performance (frontend) | **Lighthouse CI** | All major routes |
| Visual regression | Playwright screenshots + pixel diff | All screens, four breakpoints |

---

## 3. Unit Tests — Simulation Rules (`packages/sim-core`)

### 3.1 Scope

`packages/sim-core` exports pure functions with no I/O. Tests here run in < 1 second total (no DB spin-up, no DOM). Every exported function that touches game logic must have unit coverage.

### 3.2 Determinism test

The determinism test is the most critical single test in the suite. It verifies that the simulation engine is a pure function: same state + same seed → same output.

```typescript
// sim-core/src/__tests__/determinism.test.ts
import { describe, it, expect } from 'vitest';
import { runTick } from '../engine';
import { buildTestState } from '../testing/miniWorldBuilder';

describe('tick determinism', () => {
  it('produces identical output for identical inputs across 10 runs', () => {
    const state = buildTestState({ seed: 42, npcs: 420, players: 10 });
    const results = Array.from({ length: 10 }, () => runTick(state, { seed: 42 }));
    for (let i = 1; i < results.length; i++) {
      expect(results[i].canonicalHash).toBe(results[0].canonicalHash);
    }
  });

  it('produces different output for different seeds', () => {
    const state = buildTestState({ seed: 42, npcs: 420, players: 10 });
    const r1 = runTick(state, { seed: 1 });
    const r2 = runTick(state, { seed: 2 });
    expect(r1.canonicalHash).not.toBe(r2.canonicalHash);
  });
});
```

**This test is pinned and may never be disabled.**

### 3.3 Election math (ported from legacy `elections.hardening.test.ts`)

The original Lorsain test suite includes extensive hardening tests for the electoral math. These cover:

- **STV (Single Transferable Vote) for National Assembly:**
  - Exact seat allocations for a fixed 48-constituency scenario.
  - Edge cases: tied candidates at elimination threshold; exhausted ballots; multi-seat constituencies with one candidate; exact quota at boundary.
  - STV count produces the same result for the same ballot set regardless of candidate ordering in input.

- **RCV / IRV for Presidential elections:**
  - Single-winner majority; multi-round elimination; last-place tie-breaking; independent candidacy.
  - Eligibility gating: ineligible candidates filtered before the count.

- **D'Hondt proportional allocation (if used for party-list fallback):**
  - Divisor sequence; threshold enforcement; exact seat totals sum to 420.

```typescript
// All ported to packages/sim-core/src/__tests__/elections.hardening.test.ts
// Run: pnpm vitest run packages/sim-core/src/__tests__/elections.hardening.test.ts
```

**These tests document canon.** A change to the electoral algorithm must update these tests with an explicit comment explaining the design decision.

### 3.4 NPC decision engine regression tests

NPC behaviour must be stable across refactors. Tests cover:

- **Scoring stability:** given an NPC with fixed attributes and a fixed game state, the top-scored action is the same across 100 runs.
- **Action variety:** given a population of 50 NPCs with varied attributes in an identical state, their action distributions are heterogeneous (NPCs are not all doing the same thing).
- **Whip compliance:** NPC with high loyalty score votes with the whip when a binding instruction is set.
- **Rebellion:** NPC with high ambition and low loyalty, holding a bill that conflicts with their ideology, votes against the whip with probability proportional to rebellion score. Tested over 1000 seeded runs; proportion within ±5% of expected.
- **Action point cap:** NPC never submits more actions than their per-tick cap.

```typescript
// packages/sim-core/src/__tests__/npc.regression.test.ts
```

### 3.5 Tick pipeline unit tests

| Test | Assertion |
|---|---|
| Idempotent command deduplication | Submitting the same `idempotency_key` twice → second is rejected |
| Action deadline enforcement | Command submitted after `tick_fire_time` is queued for next tick |
| Tick-in-progress guard | A tick in `in_progress` state cannot be re-triggered |
| Election resolution gate | `resolveAssemblyElection` is not called until all candidate filings are closed |
| Policy state vector update | Enacting a bill with known effects updates the vector by the specified delta |

### 3.6 Test utilities

```typescript
// packages/sim-core/src/testing/miniWorldBuilder.ts
// Builds a minimal but complete game state for testing.
// Supports:
//   buildTestState({ seed, npcs, players, parties })
//   buildElectionState({ constituency, candidates, ballots })
//   buildCabinetState({ pmIsHuman, ministersHuman })
```

The `miniWorldBuilder` is imported from the legacy project (`miniWorldBuilder` in `packages/sim/src/`) and adapted for the online sim-core package. It must never make network or database calls.

---

## 4. Component Tests (`apps/web`)

Vitest + React Testing Library for unit-level component tests. These are **not full browser tests** — they run in jsdom and are fast.

### What to test at component level

- **Form validation UI:** Character creation form shows correct error messages for invalid name, out-of-range age, missing constituency.
- **Action point indicator:** Renders correct remaining actions count; shows "0 remaining" state.
- **Portrait upload flow state machine:** Upload pending → moderation pending → approved → displayed. Each state renders correctly.
- **Vote UI:** Open window → vote submitted → window closed → abstain recorded. State transitions render correctly.
- **Political inbox drawer:** Urgent / soon / info categories render; direct navigation links work.
- **Tick countdown:** Displays correct time remaining; shows "processing" state during tick.

### What NOT to test at component level

Do not test pixel-level layout or visual appearance in component tests — that belongs in the visual QA strategy (see [VISUAL_QA_STRATEGY.md](VISUAL_QA_STRATEGY.md)). Component tests verify **behaviour**, not appearance.

---

## 5. API Integration Tests

Integration tests run against a **real PostgreSQL database** spun up via Docker Compose. They test the full HTTP layer including route handler, Zod validation, database query, and response shape.

```bash
# Run integration tests
docker compose up -d postgres
pnpm vitest run apps/web/src/__tests__/integration
```

### Key integration test cases

| Test | What it verifies |
|---|---|
| `POST /api/auth/register` with duplicate email | Returns 409; second account not created |
| `POST /api/commands` with invalid Zod payload | Returns 422 with structured error; no DB write |
| `POST /api/commands` with expired session | Returns 401 |
| `POST /api/commands` duplicate `idempotency_key` | Returns 200 with same response as first call; DB row count unchanged |
| `GET /api/politicians/:id` | Returns correct ETag; `304` on second request with matching `If-None-Match` |
| `GET /api/politicians?fields=id,full_name` | Returns only requested fields; no extra fields leaked |
| `POST /api/portraits/upload` valid file | Returns 202; portrait row in DB with `moderation_status = pending` |
| `POST /api/portraits/upload` oversized file | Returns 413 before DB write |
| Assembly vote window closed | `POST /api/commands` with `cast_vote` after window close → 409 |

### Database state management

Each integration test runs in its own transaction, rolled back after the test. The `db` fixture:

```typescript
// apps/web/src/__tests__/fixtures/db.ts
export async function withTestDb(fn: (db: TestDb) => Promise<void>) {
  const db = await createTestDb();
  await db.transaction(async (tx) => {
    await fn(createTestDbFromTx(tx));
    // transaction always rolled back — no test pollution
    throw new RollbackError();
  });
}
```

---

## 6. Sim Worker Integration Tests

The sim worker is a separate Node.js process. Its integration tests run against a Docker Postgres instance with a seeded scenario.

### Turn worker integration test cases

| Test | Assertion |
|---|---|
| Full tick with 420 NPCs | Tick completes without error; `tick_log` row inserted with `status = complete` |
| Full tick idempotency | Running the same tick twice (second run finds `status = complete`) → no-op |
| Tick with one human command | Human's canvass action is applied; electorate opinion delta is non-zero in correct constituency |
| Tick with conflicting commands | Two players targeting the same action slot → one wins deterministically; other is queued |
| Assembly election resolution | STV count produces valid seat allocations summing to expected constituency seats |
| Presidential election resolution | IRV count produces a winner with > 50% of active ballots |
| Failed tick recovery | Inject a failure at the midpoint of the tick; confirm rollback; re-run succeeds |

---

## 7. End-to-End Playwright Tests

Playwright tests run in a **real browser** (Chromium by default; also Firefox and WebKit in CI). They test complete user flows against a locally running application with Docker Postgres.

### Setup

```typescript
// playwright.config.ts
export default defineConfig({
  use: {
    baseURL: 'http://localhost:3000',
    viewport: { width: 1440, height: 900 },  // default; individual tests override
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'docker compose up -d && pnpm dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
  },
});
```

### Core E2E test suite

**Authentication flows:**
- Register with valid email and password → verify email → character creation → home screen.
- Login with correct credentials → redirect to home.
- Login with wrong password → error message shown; no redirect.
- Session expiry → redirect to login with return URL preserved.

**Character creation:**
- Complete character creation form with all required fields → character appears in politician profile.
- Character creation with invalid name (fails Terena cultural validator) → inline error.
- Duplicate character creation attempt → redirect to existing character.

**Portrait upload:**
- Upload valid JPEG portrait → crop UI shown → submit → 202 received → pending state shown.
- Upload file exceeding size limit → error message shown; no upload request sent.
- Upload non-image file type → rejected at input validation.

**Public statement:**
- Post statement → appears in feed within 1 s.
- Endorse another politician's statement → endorsement count increments.
- Post statement with profanity → filtered; error message shown.

**Private messaging:**
- Send DM to another account → recipient's inbox shows message.
- Send DM to NPC → message stored; no live reply.

**Assembly vote:**
- Navigate to open vote window → cast vote → vote confirmation shown.
- Navigate to closed vote window → vote button disabled; result shown.

**Portrait moderation (admin):**
- Admin user sees portrait moderation queue.
- Approve portrait → portrait appears on politician profile.
- Reject portrait → pending state cleared; player notified.

### NPC regression via E2E

A lightweight NPC regression test via Playwright:

```typescript
test('NPC fills Assembly seat after election', async ({ page }) => {
  // Log in as admin; trigger test tick with known seed.
  // After tick, verify Assembly has 420 seats filled.
  await page.goto('/admin/trigger-tick?seed=REGRESSION_SEED_001');
  await page.waitForSelector('[data-testid="tick-complete"]');
  await page.goto('/assembly');
  const seatCount = await page.locator('[data-testid="seat-row"]').count();
  expect(seatCount).toBe(420);
});
```

This runs in CI on every merge to `main`.

---

## 8. CI Pipeline

```yaml
# .github/workflows/ci.yml  (or equivalent)
jobs:
  sim-core-unit:
    runs-on: ubuntu-latest
    steps:
      - run: pnpm vitest run packages/sim-core

  web-unit:
    runs-on: ubuntu-latest
    steps:
      - run: pnpm vitest run apps/web/src --exclude '**integration**'

  integration:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
        env: { POSTGRES_DB: lorsain_test, POSTGRES_PASSWORD: test }
    steps:
      - run: pnpm vitest run apps/web/src/__tests__/integration
      - run: pnpm vitest run apps/sim-worker/src/__tests__/integration

  e2e:
    runs-on: ubuntu-latest
    steps:
      - run: docker compose up -d
      - run: pnpm playwright test

  performance:
    runs-on: ubuntu-latest
    steps:
      - run: pnpm build
      - run: pnpm size-limit          # fails if JS > 200 KB compressed
      - run: pnpm lighthouse-ci       # fails if LCP > 2.5 s or CLS > 0.1
```

**CI must never call an LLM API.** Any test that would require a live LLM call is a design error.

---

## 9. Test Coverage Policy

| Package | Minimum line coverage | Enforcement |
|---|---|---|
| `packages/sim-core` | **90%** — this is the game's heart | CI fails below threshold |
| `packages/db` | 70% | CI warns below threshold |
| `apps/web/src/lib` (pure utilities) | 80% | CI fails below threshold |
| `apps/web/src/components` | No line coverage requirement | Behaviour-tested via Playwright |
| `apps/sim-worker` | 75% | CI warns below threshold |

Coverage is measured with Vitest's built-in `--coverage` flag using the V8 provider.

---

## 10. Adapting Legacy Tests

The following test files are ported from the original Lorsain project. Each is adapted to:
1. Remove single-player session assumptions.
2. Remove browser/Dexie storage calls.
3. Use `miniWorldBuilder` from `packages/sim-core/src/testing/`.

| Legacy file | Online target | Notes |
|---|---|---|
| `determinism.test.ts` | `packages/sim-core/src/__tests__/determinism.test.ts` | Direct port; replace `parseSaveFile` fixture with `buildTestState` |
| `elections.hardening.test.ts` | `packages/sim-core/src/__tests__/elections.hardening.test.ts` | Direct port; remove `sessionId` parameter |
| `phase1.test.ts` through `phase6.test.ts` | `packages/sim-core/src/__tests__/integration/phase*.test.ts` | Adapt: each phase runs against a real DB (Docker) |
| (NPC agent tests if present) | `packages/sim-core/src/__tests__/npc.regression.test.ts` | Reconstruct from documented behaviour |

---

*See also: [TECHNICAL_ARCHITECTURE.md §1.7](TECHNICAL_ARCHITECTURE.md) · [VISUAL_QA_STRATEGY.md](VISUAL_QA_STRATEGY.md) · [PERFORMANCE_QA_STRATEGY.md](PERFORMANCE_QA_STRATEGY.md) · [TURN_ENGINE_DESIGN.md §8](TURN_ENGINE_DESIGN.md)*
