# Performance QA Strategy — Lorsain Online

> **Phase 0 Planning Document**  
> Status: Draft | Last updated: December 2026  
> Related: [PERFORMANCE_AND_BANDWIDTH_SPEC.md](PERFORMANCE_AND_BANDWIDTH_SPEC.md) · [TESTING_STRATEGY.md](TESTING_STRATEGY.md) · [VISUAL_QA_STRATEGY.md](VISUAL_QA_STRATEGY.md) · [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) · [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md)

---

## 1. Purpose and Scope

Performance QA verifies that the application meets the **hard budgets** defined in [PERFORMANCE_AND_BANDWIDTH_SPEC.md](PERFORMANCE_AND_BANDWIDTH_SPEC.md). Budget numbers are not goals — they are pass/fail gates. CI fails if any gate is breached.

This document describes **how we measure**. The spec document describes **what the numbers are**. When the two disagree, the spec wins (update this document to match the spec, not the other way around).

**Three dimensions of performance measurement:**

| Dimension | What it covers | Primary tool |
|---|---|---|
| **Frontend load performance** | Bundle size, LCP, INP, CLS, font load, route transitions | Lighthouse CI + Playwright network |
| **Network bandwidth** | Bytes and requests per screen, per interaction, per idle period | Playwright network interception |
| **Backend latency and throughput** | API response times, tick processing duration, SSE delivery latency | Vitest integration + k6 load test |

---

## 2. Measurement Scenarios

Each scenario maps to one or more automated tests. Scenarios are run in CI against a production-build application.

### 2.1 Cold load

**Definition:** A first-time visitor with an empty cache navigates to the home screen.

**What to record:**
- Total bytes transferred (HTML + CSS + JS + fonts; no images loaded yet)
- Number of HTTP requests
- JavaScript bundle size (compressed, over wire)
- Time to First Byte (TTFB)
- Largest Contentful Paint (LCP)
- Cumulative Layout Shift (CLS)

**Pass criteria (from spec):**
- Total uncompressed: < 500 KB
- JS (compressed): < 200 KB
- LCP: < 2.5 s
- CLS: < 0.1

**Tool:** Lighthouse CI on the home screen. Additionally, Playwright network interception records exact bytes.

```typescript
// tests/perf/cold-load.spec.ts
test('cold load — home screen', async ({ page }) => {
  const transferred: number[] = [];
  page.on('response', async (response) => {
    const buffer = await response.body().catch(() => Buffer.alloc(0));
    transferred.push(buffer.length);
  });

  await page.goto('/', { waitUntil: 'networkidle' });

  const totalBytes = transferred.reduce((a, b) => a + b, 0);
  expect(totalBytes).toBeLessThan(500_000);     // 500 KB uncompressed

  const jsBytes = await getJsTransferredBytes(page);
  expect(jsBytes).toBeLessThan(200_000);        // 200 KB compressed (Playwright records compressed bytes from Content-Length)
});
```

### 2.2 Warm load (SPA navigation)

**Definition:** An authenticated user navigates between routes in the same session (browser cache warm, SSE connection established).

**What to record per navigation:**
- Incremental JSON/RSC payload bytes
- Number of new network requests triggered
- Navigation time (route transition start → page interactive)

**Pass criteria:**
- Navigation payload: < 50 KB per route transition
- No requests for already-cached static assets (verify via `304 Not Modified` or no request)

**Measured routes:**
- Home → Politician profile
- Home → National Assembly
- Home → Electoral map
- Politician profile → Party page
- Party page → Statement feed

```typescript
test('warm navigation — home to assembly', async ({ page }) => {
  await loginAsTestUser(page);
  await page.goto('/');           // warm the cache
  
  const navigationBytes: number[] = [];
  page.on('response', async (r) => {
    if (!r.url().includes('/static/') && r.status() !== 304) {
      const buf = await r.body().catch(() => Buffer.alloc(0));
      navigationBytes.push(buf.length);
    }
  });

  await page.click('[href="/assembly"]');
  await page.waitForLoadState('networkidle');

  const total = navigationBytes.reduce((a, b) => a + b, 0);
  expect(total).toBeLessThan(50_000);   // 50 KB incremental
});
```

### 2.3 Portrait-heavy screens

**Definition:** A screen containing multiple politician portraits is loaded for the first time (portraits not cached).

**What to record:**
- Number of portrait image requests
- Total portrait image bytes transferred
- LCP (the hero portrait is typically the LCP element)
- Whether any portrait causes CLS

**Screens tested:**
- Politician profile page (1 hero portrait at 400 × 400)
- Party roster page (20 members, 200 × 200 portraits)
- Cabinet display (15 ministers)
- Election ballot (10 candidates, 80 × 80 portraits)

**Pass criteria:**
- Each portrait variant within budget from spec (80w ≤ 5 KB, 200w ≤ 15 KB, 400w ≤ 40 KB)
- NPC politicians: 0 image requests (CSS/SVG placeholders only — verified by asserting no `<img>` tags with `src` matching the portrait CDN domain for NPC rows)
- CLS on portrait-heavy screen: < 0.1

```typescript
test('portrait grid — NPC assembly — zero image requests', async ({ page }) => {
  await page.goto('/assembly?fixture=npc-only');
  
  const portraitRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes(CDN_PORTRAIT_DOMAIN)) {
      portraitRequests.push(req.url());
    }
  });

  await page.waitForLoadState('networkidle');
  expect(portraitRequests).toHaveLength(0);  // no image requests for NPC portraits
});
```

### 2.4 Map load

**Definition:** The electoral map route is loaded for the first time.

**What to record:**
- District geometry file size (TopoJSON from CDN)
- Political overlay layer size (party colour data)
- Number of requests
- Time from navigation start to map interactive

**Pass criteria:**
- Geometry file (TopoJSON): ≤ 100 KB compressed
- Political overlay: < 5 KB
- Total map route initial load: < 150 KB
- Map JS renderer is dynamically imported (not in root bundle — verified by asserting `/static/js/map*.js` is not present in the initial cold load network log)

**Conditional GET test:**
- Load the map; record the ETag.
- Navigate away and back.
- Assert the geometry file returns `304 Not Modified` (not re-downloaded).

### 2.5 Messaging and statement feed

**Definition:** A player opens the message inbox with 5 threads and 50 total messages.

**What to record:**
- API response bytes for `/api/messages?limit=20`
- Bytes per page of message pagination
- Feed page bytes for `/api/statements?limit=20`

**Pass criteria:**
- Any list API response: < 50 KB (from spec §9 CI gate)
- Pagination: each page < 50 KB
- Statement feed with 20 items and no portrait images: < 20 KB

### 2.6 Idle client bandwidth

**Definition:** A logged-in client sits on the home screen for 10 minutes with no user interaction.

**What to record:**
- Total bytes received during the 10-minute window
- Number of HTTP requests (should be 0 or near-0 beyond SSE keep-alive)

**Pass criteria:**
- SSE connection held open: ✅
- Zero polling requests: ✅ (no `setInterval` polling)
- Total bytes in 10 minutes: < 10 KB (SSE keep-alive pings only)

```typescript
test('idle client — 10 minutes — near-zero bandwidth', async ({ page }) => {
  await loginAsTestUser(page);
  await page.goto('/');
  await page.waitForLoadState('networkidle');

  let idleBytes = 0;
  page.on('response', async (r) => {
    if (!r.url().includes('/events')) {   // exclude the SSE connection itself
      const buf = await r.body().catch(() => Buffer.alloc(0));
      idleBytes += buf.length;
    }
  });

  await page.waitForTimeout(10 * 60 * 1000);  // 10 minutes
  expect(idleBytes).toBeLessThan(10_000);     // < 10 KB
});
```

*Note: idle tests run in a background CI job, not on every commit. They are triggered nightly.*

### 2.7 Data-saving mode

**Definition:** A player enables data-saving mode; then navigates to a portrait-heavy screen.

**What to record:**
- Portrait image requests (should be 0 — portraits replaced by CSS placeholders for all politicians)
- Total bytes for the screen compared to non-data-saving baseline
- Functionality parity (all actions still accessible)

**Pass criteria:**
- Zero portrait CDN requests in data-saving mode
- Bandwidth reduction ≥ 60% on portrait-heavy screens compared to default mode

---

## 3. Workload Estimates

These estimates inform load test configuration. Source: [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md) + [TURN_ENGINE_DESIGN.md §11](TURN_ENGINE_DESIGN.md).

| Scenario | Concurrent users | Requests/second | Notes |
|---|---|---|---|
| Phase 1 alpha | 10–50 | < 5 | Early access testing |
| Phase 1 target | 100 | 10–20 | Baseline load test |
| Phase 2 target | 500 | 50–100 | Pre-election campaign surge |
| Post-tick state refresh | 500 (burst) | ~500 in 60s | All clients refresh after tick fires |
| Tick processing (backend) | N/A | 420 NPC decisions + player commands | Single worker; must complete in < 5 min |

### k6 load test for tick endpoint

```javascript
// tests/load/tick-burst.js
import http from 'k6/http';
import { check } from 'k6';

export const options = {
  scenarios: {
    post_tick_refresh: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 500 },   // ramp to 500 concurrent in 30s
        { duration: '60s', target: 500 },   // hold for 60s
        { duration: '10s', target: 0 },     // ramp down
      ],
    },
  },
  thresholds: {
    'http_req_duration': ['p(95)<500'],    // p95 < 500 ms
    'http_req_failed': ['rate<0.01'],      // < 1% failure rate
  },
};

export default function () {
  const res = http.get(`${__ENV.BASE_URL}/api/game-state`, {
    headers: { Authorization: `Bearer ${__ENV.TEST_TOKEN}` },
  });
  check(res, { 'status 200': (r) => r.status === 200 });
}
```

### Sim worker tick performance test

The tick worker integration test records wall-clock time:

```typescript
test('sim worker tick — 420 NPCs — completes in < 60s', async () => {
  const state = await seedTestDb({ npcs: 420, players: 10 });
  const start = Date.now();
  await triggerTestTick(state.tickId);
  const duration = Date.now() - start;
  expect(duration).toBeLessThan(60_000);  // 60 seconds absolute maximum
  // Soft target: < 10 seconds. Alert if > 30 seconds.
});
```

---

## 4. Lighthouse CI Configuration

Lighthouse CI runs on the full production build against all major routes.

```javascript
// lighthouserc.js
module.exports = {
  ci: {
    collect: {
      url: [
        'http://localhost:3000',              // home
        'http://localhost:3000/politicians/[id]',
        'http://localhost:3000/assembly',
        'http://localhost:3000/map',
        'http://localhost:3000/messages',
      ],
      numberOfRuns: 3,
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.8 }],
        'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
        'interaction-to-next-paint': ['error', { maxNumericValue: 200 }],
        'total-blocking-time': ['warn', { maxNumericValue: 300 }],
        'unused-javascript': ['warn', { maxNumericValue: 20000 }],
      },
    },
    upload: {
      target: 'temporary-public-storage',
    },
  },
};
```

Lighthouse runs on the **production build** (`pnpm build && pnpm start`), not `pnpm dev`. Development builds are not representative.

---

## 5. Bundle Size Gate

The bundle size gate uses `size-limit`:

```json
// package.json
{
  "size-limit": [
    {
      "path": "apps/web/.next/static/chunks/main-*.js",
      "limit": "60 KB",
      "gzip": true,
      "name": "Root layout JS"
    },
    {
      "path": "apps/web/.next/static/chunks/*.js",
      "limit": "200 KB",
      "gzip": true,
      "name": "Total JS (compressed)",
      "running": false
    }
  ]
}
```

**On any PR that increases the bundle by > 5 KB (compressed):** CI posts an automated comment with the before/after size and requires a performance review note in the PR description.

---

## 6. API Response Size Gate

Custom Vitest assertions in integration tests:

```typescript
// shared assertion used in all API integration tests
export function assertResponseBudget(body: unknown, maxBytes = 50_000) {
  const size = Buffer.byteLength(JSON.stringify(body), 'utf8');
  expect(size).toBeLessThan(maxBytes);
}

// example usage
test('GET /api/politicians — list response within budget', async () => {
  const res = await request(app).get('/api/politicians?limit=20').expect(200);
  assertResponseBudget(res.body);       // < 50 KB
});
```

---

## 7. Regression Gates

A regression is defined as any metric that **worsens by more than the tolerance** compared to the last passing baseline.

| Metric | Regression tolerance | Action on breach |
|---|---|---|
| Cold load total bytes | +10% | CI fails; PR blocked |
| JS bundle (compressed) | +5 KB | CI fails; PR blocked |
| LCP | +200 ms | CI fails; PR blocked |
| CLS | +0.02 | CI fails; PR blocked |
| API list response size | +10% | CI fails; PR blocked |
| Portrait variant size | +1 KB | CI fails; PR blocked |
| Tick processing time (integration test) | +50% | CI warns; reviewer must approve |
| p95 API latency (load test) | > 500 ms | CI warns on nightly; must be fixed before next phase |

Regression baselines are stored as JSON artifacts in CI and committed to source control in `tests/perf/baselines/`. The baseline is updated manually when an intentional performance-impacting change is merged.

---

## 8. Production Monitoring

After deployment, the following must be in place before Phase 5 beta:

| Monitor | Tool | Alert threshold |
|---|---|---|
| Real-user LCP p75 | Web Vitals API → analytics beacon | > 2.5 s |
| Real-user CLS p75 | Web Vitals API → analytics beacon | > 0.1 |
| API p95 latency per endpoint | Hosting provider metrics / custom middleware | > 500 ms |
| CDN egress | Cloudflare Analytics (or equivalent) | > monthly budget from cost model |
| Tick processing duration | Custom metric from sim worker | > 5 minutes |
| Bundle size drift | Dependabot PR + size-limit re-run | > 5 KB increase per dependency bump |
| SSE connection count | Server metrics | Unexpected drop (may indicate connection failures) |

---

*See also: [PERFORMANCE_AND_BANDWIDTH_SPEC.md](PERFORMANCE_AND_BANDWIDTH_SPEC.md) · [TESTING_STRATEGY.md](TESTING_STRATEGY.md) · [VISUAL_QA_STRATEGY.md](VISUAL_QA_STRATEGY.md) · [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md)*
