# Signed-in browser acceptance report (2026-12-24)

Target: isolated owner-testing app on `http://127.0.0.1:3019`, database `lorsain-2-dev-terena-owner-test-20261224-v2`. The app was serving the isolated production build that was restarted earlier on 24 December. Source files were being edited by other workstreams during this review, so findings describe the build that was actually running, not an unbuilt working tree.

Method: Playwright with headless Chromium (existing browser binary `chromium_headless_shell-1228`). Signed in with all seven handoff accounts through the real `/login` form. Checked desktop 1440x900 in the default theme, light theme on five key pages, and mobile 390x844 on seven key pages. Captured 57 screenshots and read 13 of them directly. Probed seven more server-rendered pages for contextual tabs. No destructive actions, no form submissions beyond login, no account or password changes, no reset, and no direct database writes were performed.

Status update later on 2026-12-24: defects 1 to 4 below were fixed (section navigation constants moved to a server-safe module, Chronicle links moved to `/news/post/<id>`, admin task widgets moved to `/api/admin/tasks`, and Situation Room was removed from the duplicate parent highlight). A route sweep on the then current build re-ran 57 signed-in runs across the seven accounts and desktop/mobile viewports with 0 non-200 responses, no page-level horizontal overflow, no runtime error overlay, no hydration failure and no failed requests; a 14-route missing-translation sweep passed. Defect 5, the remote Wikimedia crisis thumbnail, remains open. The vacant Court and missing Floor Leader/Whip observations describe the fixture at review time; the owner-testing world was later rebuilt with 9 of 9 Justices and 12 Floor Leader/Whip terms. The review and re-run were route rendering and authentication checks; they did not exercise votes, drafting, dialogs, filters, forms or other actions. The final build for `873fd0d49` and the later harness/documentation commits was checked by HTTP routes and login only, not by a browser run.

Screenshots and raw results are in the ignored folder `.cache/acceptance-20261224/` (`results.json` plus PNG files). Nothing in this folder is committed.

## Summary

| Check                                                  | Result                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Login through `/login` UI, all 7 accounts              | Passed, every account reached its signed-in landing page                                   |
| Route visits (57 account/viewport/theme runs)          | All returned HTTP 200, final URLs matched expected redirects                               |
| Application error overlays or hydration failures       | None seen in the 57 runs or 7 extra probes                                                 |
| Root horizontal overflow at 390x844 and 1440x900       | None                                                                                       |
| Mobile table and Assembly tab strips                   | Scroll horizontally inside their own containers (`overflow-x: auto`); page width is stable |
| Light theme                                            | Distinct light surfaces and dark text, readable on the five checked pages                  |
| Sampled same-origin links from the signed-in dashboard | 31 checked, none returned 4xx                                                              |
| Console errors, failed requests                        | Three pages had 404 requests, listed below                                                 |

Checked route families: home/dashboard, Terena country overview (redirects to `/politics`), Assembly overview, leadership, committees, Terena Code, legislation, office, Court, Situation Room, elections, economy, government, parties, provinces, Chronicle/news, campaign manager, `/control` for moderator and administrator, and `/control/world/terena-world`.

## Defects found, ranked

### 1. Contextual section tabs disappear on server-rendered pages (high)

The Assembly pages `/assembly/code`, `/assembly/committees`, `/assembly/leadership`, `/assembly/leadership/elections`, `/assembly/office` and `/assembly/accountability` render the institutional banner without the `.lr-inst-tabs` strip. The tab strip appears on `/assembly` and `/assembly/legislation` (client components), and on `/court` and `/situation-room`. The same absence was confirmed on `/politics`, `/factions`, `/history`, `/provinces/governors` and `/government/executive`.

Likely cause: `src/components/lorsain/SectionNav.tsx` starts with `"use client"` and also exports the navigation constants (`ASSEMBLY_NAV`, `GOVERNMENT_NAV`, `POLITICS_NAV`, `PROVINCES_NAV`, `FACTIONS_NAV`, `WORLD_NAV`). Server components that import these constants from the client module receive a client-reference proxy rather than an array. `InstitutionalHeader` checks `tabs && tabs.length > 0`, so the strip is silently skipped. Client components importing the same constants render tabs correctly.

Suggested fix: move the plain navigation arrays into a pure module (for example `src/lib/navigation/sectionNavItems.ts` or `lorsainNav.ts`) and import them from both `SectionNav.tsx` and every server page. Affected server pages include `src/app/assembly/code/page.tsx`, `committees/page.tsx`, `leadership/page.tsx`, `leadership/elections/page.tsx`, `office/page.tsx`, `accountability/page.tsx`, `src/app/politics/page.tsx`, `src/app/factions/page.tsx`, `src/app/history/page.tsx`, `src/app/provinces/governors/page.tsx` and `src/app/government/executive/page.tsx`.

### 2. Chronicle official wire link points at a missing route (high)

On `/chronicle` the Official wire headline "Republic of Terena approval drops 7.7 points" links to `/news/00f1eeb85cd277649bab9404`. That URL returns 404 and triggers a failed RSC prefetch request on both `/chronicle` and `/news` (which redirects to `/chronicle`). The existing article route is `/news/post/[id]`.

Source: `src/app/chronicle/page.tsx` builds `/news/${post._id}` at lines 154, 244, 263, 278, 316, 357 and 431, while `src/components/news/NewsPost.tsx:352`, `src/lib/homepage/latestTicker.ts:141` and `src/lib/inbox/sourceLink.ts:215` use `/news/post/${id}`. Update the Chronicle links to `/news/post/${id}`.

### 3. Administrator tasks widget calls missing API paths (high)

As `owner.admin`, `/control` redirects to `/control/overview/dashboard` and shows a "Failed to load tasks" panel. The browser requested `/api/control/overview/tasks/summary` and received 404.

Source: `src/components/admin/tasks/TasksWidget.tsx:74` fetches `/api/control/overview/tasks/summary`. `src/components/admin/tasks/TasksPageClient.tsx` also calls `/api/control/overview/tasks`, `/api/control/overview/tasks/:id`, and `/api/control/overview/tasks/lessons...` at lines 81, 89, 104, 314, 328 and 438. The actual API routes live under `src/app/api/admin/tasks/` (`/api/admin/tasks/summary`, `/api/admin/tasks`, `/api/admin/tasks/[id]`, `/api/admin/tasks/lessons`). Point both components at the existing admin routes or add a reviewed alias.

### 4. Situation Room marks Politics and World both active (medium)

The top navigation underlines both "Politics" and "World" on `/situation-room`. Other institutional pages underline only their own section. Source: `src/lib/navigation/lorsainNav.ts` lists `/situation-room` in the Politics `match` array (around line 60) and again in the World `match` array (around line 298). Keep it in one section so only one parent tab is active.

### 5. Crisis thumbnail is a remote image that renders as an empty box initially (medium)

On `/situation-room`, the "Extreme Heat Wave" card shows a blank dark thumbnail square. The `<img>` points to `https://commons.wikimedia.org/wiki/Special:FilePath/Termometro%2042%20grados.jpg?width=320` from `src/lib/crises/crisisImages.ts` (rendered in `src/app/situation-room/page.tsx:216`). Direct curl to Wikimedia returns 302, so the host is reachable from this machine, but the lazy external image had not painted within the first 900 ms of page load in headless Chromium. Every crisis card depends on live Wikimedia requests, which adds an external runtime dependency and slow first paint. Prefer a local optimized copy or a local image proxy with caching, and keep the licensing record.

## State observations for owner testing

- The Constitutional Court is completely vacant in this disposable world: `/court` shows "Vacancies 9" and nine Vacant bench cards, and `/control/world/terena-world` shows "0 of 9 seated, 9 vacant". This matches the earlier read-model checks, so it is a world-state gap rather than a rendering defect, but an owner inspecting the Court sees no Justices.
- The Assembly shows 412 of 420 seats filled and 8 vacant. The admin panel also reports "No Floor Leaders or Whips recorded."
- These fixture gaps are useful to seed or document before owner handoff so the owner can test Court and leadership workflows.

## Limits

- Read-only review: no votes, bill submissions, appointments, dialogs beyond login, or administrative mutations were exercised. Keyboard-only navigation, touch gestures, form validation, and destructive confirmation dialogs were not tested.
- Light theme was checked on five pages only. Dark and light themes were set through the existing `ahd-theme` local storage key.
- The running app on port 3019 will need a rebuild and restart after the fixes above; several source files were being changed by other workstreams during this review.
- No changes were made to source code, databases, or servers by this review.
