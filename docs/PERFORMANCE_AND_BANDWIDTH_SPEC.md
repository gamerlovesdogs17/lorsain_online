# Performance and Bandwidth Specification

> **Phase 0 Planning Document**  
> Status: Draft | Last updated: December 2026  
> Related: [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) · [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md) · [HOSTING_AND_COST_MODEL.md](HOSTING_AND_COST_MODEL.md)

---

## 1. Budget Summary

These are hard targets, not aspirational. Every new feature must be evaluated against these budgets before merging.

| Metric | Budget | Notes |
|---|---|---|
| Cold page load (HTML + CSS + JS) | **< 500 KB** total uncompressed | First visit, no cache |
| JavaScript (compressed, over wire) | **< 200 KB** gzip/brotli | Measured at the network level |
| Navigation (SPA route transition payload) | **< 50 KB** | Incremental JSON + RSC payload |
| Mutation response (command POST) | **< 10 KB** | Acknowledgment + changed state delta |
| Human portrait (largest variant) | **< 40 KB** WebP | 400 × 400 px, quality-optimised |
| NPC portrait image requests | **0** | CSS/SVG placeholders only; see §6 |
| Idle client bandwidth | **≈ 0** | SSE open connection; no polling |
| Map tile / overlay initial load | **< 150 KB** | Geometry cached; only political layer transmitted |
| LCP (Largest Contentful Paint) | **< 2.5 s** | Per Core Web Vitals "Good" threshold |
| INP (Interaction to Next Paint) | **< 200 ms** | Per Core Web Vitals "Good" threshold |
| CLS (Cumulative Layout Shift) | **< 0.1** | Portraits and map must reserve layout space |

---

## 2. JavaScript Bundle Strategy

### 2.1 Route Splitting

Next.js App Router does automatic code splitting per route segment. Beyond that:

- Each major game section (map view, politician profile, legislature, elections, messages) is a distinct route with its own chunk.
- Heavy libraries (map renderer, chart library) are dynamically imported inside the component that needs them, not in the root layout.
- The root layout JS should be < 60 KB compressed: only auth state, navigation shell, SSE setup.

### 2.2 Dependency Audit

Before adding any npm package, check its bundle cost on [bundlephobia.com](https://bundlephobia.com). Rules:
- No package > 20 KB (compressed) added without explicit sign-off.
- Prefer modular packages (lodash-es, date-fns/esm) over monolithic ones.
- Run `npx @next/bundle-analyzer` in CI and fail the build if JS budget is exceeded.

### 2.3 Tree Shaking

- All imports must be named, not namespace: `import { formatDate } from 'date-fns'` not `import * as dateFns`.
- Zod is imported from `zod/v4` (tree-shakeable in Zod 4+).
- Drizzle is server-only (never imported in client components).

---

## 3. API Response Design

### 3.1 Field Selection

API endpoints that return lists support a `fields` query parameter:

```
GET /api/politicians?fields=id,full_name,party_id,portrait_key&limit=20
```

The default field set for list endpoints excludes heavy fields (bio, npc_traits). Full detail is available on the individual resource endpoint.

### 3.2 Pagination

All list endpoints are cursor-paginated (not offset-paginated) to avoid inconsistent results on concurrent inserts:

```json
{
  "data": [...],
  "next_cursor": "eyJpZCI6IjEyMyJ9",
  "has_more": true
}
```

Default page size: 20. Maximum: 100. Clients must not request > 100 items per call.

### 3.3 ETags and Conditional Requests

All GET endpoints that return cacheable data must set `ETag` headers. Clients send `If-None-Match`; server returns `304 Not Modified` with no body when content is unchanged. This makes the map political layer, office lists, and reference data effectively free on subsequent loads.

Implementation: ETag = `sha256(last_modified_at + row_count)` for collections; `sha256(updated_at + id)` for single resources.

### 3.4 Delta Updates

The SSE event stream carries structured delta events, not full state snapshots:

```json
{
  "type": "politician.updated",
  "id": "abc-123",
  "delta": { "party_id": "new-party-id", "updated_at": "2026-12-11T..." }
}
```

The client merges deltas into its local cache (React Query / SWR store). Full re-fetch only triggered on reconnect or explicit user refresh.

---

## 4. Image Delivery

### 4.1 Portrait Variants

See [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md) for the encode pipeline. Sizes served:

| Variant | Dimensions | Max File Size | Use Case |
|---|---|---|---|
| `80w` | 80 × 80 px | 5 KB | Inline mentions, vote lists, tiny avatars |
| `200w` | 200 × 200 px | 15 KB | Cards, sidebar, search results |
| `400w` | 400 × 400 px | 40 KB | Profile page hero |

The `<img>` tag must always specify `srcset` and `sizes`:
```html
<img
  srcset="/portraits/abc/80w.webp 80w,
          /portraits/abc/200w.webp 200w,
          /portraits/abc/400w.webp 400w"
  sizes="(max-width: 400px) 80px, (max-width: 800px) 200px, 400px"
  width="400" height="400"
  loading="lazy"
  decoding="async"
  alt="..."
/>
```

Always set explicit `width`/`height` to prevent CLS.

### 4.2 Format

WebP with quality 75–80. Never serve JPEG or PNG to browsers that support WebP (all modern browsers do). No AVIF in Phase 0 — encoder cost is high and benefit marginal at these sizes.

### 4.3 CDN Caching

Portrait images are served via CDN with:
```
Cache-Control: public, max-age=31536000, immutable
```
The object storage key includes a content hash, so uploading a new portrait creates a new URL — old URLs remain cacheable forever.

### 4.4 NPC Portraits: Zero Image Requests

NPC politicians **never** have an image file. They use CSS/SVG placeholders. See [PORTRAIT_SYSTEM_DESIGN.md §4](PORTRAIT_SYSTEM_DESIGN.md). This eliminates all portrait bandwidth for NPC-heavy pages (party lists, legislature views, election ballots with 20+ candidates).

---

## 5. Font Strategy

### 5.1 Subsetting

Load only the Unicode ranges actually used by the game's text content. For a Western political simulation:
```css
@font-face {
  font-family: 'GameUI';
  src: url('/fonts/gameui-latin.woff2') format('woff2');
  unicode-range: U+0020-007E, U+00A0-00FF;  /* Basic Latin + Latin-1 Supplement */
  font-display: swap;
}
```

Subsetting tool: `pyftsubset` (fonttools) run at build time. A properly subsetted woff2 for one weight should be < 15 KB.

### 5.2 System Font Fallback

For the UI chrome (navigation, buttons, form labels): use the system font stack. Reserve custom fonts for game-world content (politician names, party titles, bills).

---

## 6. Map Performance

The map view is the heaviest page. Its budget is 150 KB for the initial data load.

### 6.1 Geometry Caching

District polygon geometry is static — it never changes during a game. It is served as a pre-processed TopoJSON file from the CDN with:
```
Cache-Control: public, max-age=31536000, immutable
```
Budget for geometry file: ≤ 100 KB (TopoJSON-compressed).

### 6.2 Political Overlay Layer

Colour fill data (which party holds which district) is a tiny JSON payload:
```json
{ "district_code": "CA-05", "party_id": "...", "color_hex": "#1a73e8" }
```
Expected size: < 5 KB for a 500-district map. This is the only layer that updates per sim tick. It has an ETag and is never re-fetched if unchanged.

### 6.3 Lazy Render

Map tiles / canvas are rendered only when the map route is active. The JS for the map renderer is dynamically imported:
```typescript
const MapView = dynamic(() => import('@/components/MapView'), { ssr: false });
```
This keeps the map renderer out of the root bundle entirely.

---

## 7. Data-Saving Mode

Players can opt into a reduced-bandwidth mode. When active:
- Portrait images are not loaded (NPC placeholders shown for all politicians, including human players).
- Map tiles are hidden; district list view shown instead.
- Notification polling interval extended.
- Setting stored in `accounts.settings` JSONB and respected server-side for image URL generation.

---

## 8. Core Web Vitals Implementation Notes

### LCP < 2.5 s
- The LCP element is typically the politician hero portrait on a profile page. Preload it:
  ```html
  <link rel="preload" as="image" href="/portraits/abc/400w.webp" fetchpriority="high">
  ```
- Avoid loading LCP images lazily.
- Server Components render the initial HTML with portrait URL already resolved — no client-side waterfall.

### INP < 200 ms
- Heavy state updates (after a command is submitted) must use React `startTransition` to avoid blocking input.
- The SSE event handler updates the React Query cache, not component state directly — batched re-renders.
- Never run simulation logic (even client-side previews) synchronously on the main thread; use a Web Worker.

### CLS < 0.1
- Every `<img>` has explicit `width` and `height`.
- NPC placeholder `<div>` has the same aspect ratio as a portrait image (1:1).
- Notifications / toast messages slide in from outside the viewport, not pushing content down.
- Fonts use `font-display: swap` with a matching-metric fallback stack to minimise layout shift on font load.

---

## 9. CI Performance Gates

Add these checks to the CI pipeline and fail on regression:

| Check | Tool | Fail Threshold |
|---|---|---|
| JS bundle size | `@next/bundle-analyzer` + size-limit | > 200 KB compressed |
| Lighthouse CI (desktop) | `lighthouse-ci` | LCP > 2.5 s, CLS > 0.1 |
| API response size | Custom test assertions | Any list response > 50 KB |
| Portrait upload output | Test assertion in encode pipeline | Any variant exceeds file size budget |

---

## 10. Monitoring in Production

- **Real User Monitoring (RUM)**: Web Vitals API + small beacon to analytics endpoint.
- **API latency**: p50/p95/p99 tracked per endpoint; alert on p95 > 500 ms.
- **Bandwidth**: CDN dashboard (Cloudflare Analytics or equivalent) tracks egress.
- **Bundle drift**: Dependabot PRs that increase bundle size > 5 KB require performance review comment.
