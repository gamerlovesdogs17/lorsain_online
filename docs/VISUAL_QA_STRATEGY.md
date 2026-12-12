# Visual QA Strategy — Lorsain Online

> **Phase 0 Planning Document**  
> Status: Draft | Last updated: December 2026  
> Related: [TESTING_STRATEGY.md](TESTING_STRATEGY.md) · [PERFORMANCE_QA_STRATEGY.md](PERFORMANCE_QA_STRATEGY.md) · [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md) · [PERFORMANCE_AND_BANDWIDTH_SPEC.md](PERFORMANCE_AND_BANDWIDTH_SPEC.md) · [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md)

---

## 1. Purpose and Scope

Visual QA verifies that the application **looks correct** — layouts do not break, portraits and placeholders render at the right size and position, text does not overflow, and each screen matches the approved design system intent.

This is separate from functional testing (covered in [TESTING_STRATEGY.md](TESTING_STRATEGY.md)) and performance testing (covered in [PERFORMANCE_QA_STRATEGY.md](PERFORMANCE_QA_STRATEGY.md)). Visual QA catches regressions that functional tests cannot: a correct button that is off-screen, a portrait that breaks its container, a grid that collapses to a single column unexpectedly.

**Visual QA is mandatory.** No screen is considered "done" until it passes the visual QA gate described in §3. The visual completion gate (§7) must be signed off before each phase's exit criteria can be met.

---

## 2. Breakpoints Under Test

All screens are tested at **four canonical breakpoints**. These cover the primary device classes for the target audience.

| Breakpoint | Dimensions | Device class |
|---|---|---|
| **Desktop standard** | 1440 × 900 | Standard laptop / external monitor |
| **Desktop compact** | 1024 × 768 | Smaller laptop, legacy display, narrow browser |
| **Tablet portrait** | 834 × 1194 | iPad Pro 11" portrait |
| **Mobile** | 390 × 844 | iPhone 14 / modern Android |

```typescript
// playwright.config.ts — visual test projects
{
  name: 'visual-desktop',      viewport: { width: 1440, height: 900 }
  name: 'visual-desktop-sm',   viewport: { width: 1024, height: 768 }
  name: 'visual-tablet',       viewport: { width: 834,  height: 1194 }
  name: 'visual-mobile',       viewport: { width: 390,  height: 844 }
}
```

**Additional considerations:**
- All screenshots are taken at **device pixel ratio 1** in CI (consistent pixel dimensions).
- For tablet and mobile, touch scrolling is simulated where content overflows.
- Right-to-left layout is not in scope for Phase 0–1 (Terena is a left-to-right locale).

---

## 3. Screenshot QA Method

### 3.1 Tool

Playwright's built-in `toHaveScreenshot()` assertion with pixel-diff comparison.

```typescript
// Visual QA example
import { test, expect } from '@playwright/test';

test('home screen — populated — desktop', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await waitForPortraitsLoaded(page);    // custom helper: waits for img.complete
  await expect(page).toHaveScreenshot('home-populated-desktop.png', {
    maxDiffPixelRatio: 0.02,            // allow ≤ 2% pixel diff (font anti-aliasing)
  });
});
```

### 3.2 Reference captures

Reference screenshots are stored in `tests/visual/screenshots/__screenshots__/`. They are committed to source control. When the design is intentionally updated:

1. Delete the old reference capture.
2. Run `pnpm playwright test --update-snapshots` to generate a new reference.
3. Commit the new reference in the same PR as the design change, with a comment explaining the visual change.

**Reference captures must never be auto-updated in CI.** Only a human reviewing the diff may approve a reference update.

### 3.3 Diff threshold

| Context | Max pixel diff ratio | Rationale |
|---|---|---|
| Most screens | 2% (`maxDiffPixelRatio: 0.02`) | Accounts for font anti-aliasing variance across OS |
| Portrait images | 1% | Images should be bit-identical from CDN |
| Map overlay | 3% | SVG rendering has minor sub-pixel variance |
| Animated transitions | *(skip)* | Captured in `prefers-reduced-motion: reduce` to suppress animations |

### 3.4 Capturing animations

All visual screenshots are taken with `prefers-reduced-motion: reduce` to suppress CSS transitions and animations:

```typescript
await page.emulateMedia({ reducedMotion: 'reduce' });
```

---

## 4. Populated vs. Empty States

Every screen that displays dynamic content must be tested in **both** a populated state and an empty/zero state. These are fundamentally different layouts that often break independently.

| Screen | Populated state | Empty state |
|---|---|---|
| Home / dashboard | Player has pending actions, recent events, notifications | New player: no events yet, placeholder prompt shown |
| Politician profile | Player has portrait, bio, party membership, office | New character: no portrait (pending), no bio, no office |
| Party page — roster | Party has 20 members with portraits | Party has 1 member (founder); no portraits |
| National Assembly | 420 seats filled; active bills in queue | Freshly initialised world; no bills; seats shown as NPC placeholders |
| Public statement feed | 20 statements from various politicians | No statements yet; empty-state illustration shown |
| Message inbox | 5 conversation threads with unread messages | No messages; empty-state shown |
| Election results | Full STV results screen with 10 candidates | Election with 1 uncontested candidate |
| Moderation queue (admin) | 15 pending portrait reports | Queue empty; "Nothing pending" state |
| Coalition negotiation | Active negotiation with 3 parties and proposals | No coalition; government-formation-pending state |
| Cabinet display | 15 ministers with portraits | 0 ministers (caretaker government) |

```typescript
// fixtures/visual-states.ts
export const POPULATED_FIXTURE = 'populated-scenario';  // seed with realistic data
export const EMPTY_FIXTURE     = 'empty-scenario';       // fresh world, minimal data
```

Each test file imports the appropriate fixture and seeds the database before navigation.

---

## 5. Portrait and Placeholder States

Portraits are the most visually complex element: they come in four distinct states that must all render correctly.

| State | Description | Tested screens |
|---|---|---|
| **Human portrait — approved** | WebP image loaded from CDN; `<img srcset>` correct | Profile, party roster, cabinet, election ballot, vote list |
| **Human portrait — pending moderation** | Placeholder shown; "awaiting review" badge if own profile | Own profile only; other players see placeholder |
| **NPC portrait — CSS/SVG placeholder** | No `<img>` element; pure CSS/SVG rendered | All screens with NPCs |
| **Missing / broken image** | Portrait CDN 404; fallback renders gracefully | Simulate via `page.route('**/portraits/**', r => r.abort())` |

### NPC placeholder visual tests

NPC placeholders must render identically regardless of:
- Number of NPCs on the page (1, 10, 50, 420).
- The NPC's `portrait_seed` hash (verify 10 different seeds all render without layout break).
- The viewport size (placeholder must maintain 1:1 aspect ratio at all four breakpoints).

```typescript
test('NPC placeholder grid — 20 NPCs — mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/assembly?fixture=npc-20');
  await expect(page).toHaveScreenshot('assembly-npc-20-mobile.png');
});
```

### Portrait loading states

Test that portrait containers **never cause CLS (Cumulative Layout Shift)** while loading:

```typescript
test('politician profile — portrait loads without layout shift', async ({ page }) => {
  // Throttle network to simulate slow CDN
  await page.route('**/portraits/**', async (route) => {
    await new Promise(r => setTimeout(r, 300));  // 300ms delay
    await route.continue();
  });
  await page.goto('/politicians/abc-123');
  // CLS check: container dimensions must be reserved before image loads
  const layoutShift = await page.evaluate(() =>
    performance.getEntriesByType('layout-shift')
      .filter((e: any) => !e.hadRecentInput)
      .reduce((sum: number, e: any) => sum + e.value, 0)
  );
  expect(layoutShift).toBeLessThan(0.1);
});
```

---

## 6. Comparison to Mockups

For screens that have approved mockups in `prototypes/` (the interactive Phase 0 concept prototypes), visual QA includes a **human review step** in the PR checklist:

> **Visual review checklist (PR author completes before requesting review)**
> - [ ] Screenshots at all four breakpoints attached to PR.
> - [ ] Desktop screenshot overlaid with equivalent mockup section in a diff image.
> - [ ] Any deviations from mockup noted with rationale (technical constraint, improvement, deliberate simplification).
> - [ ] Reviewer has confirmed deviations are acceptable or requested revisions.

This is a **human judgement step**, not automated. The mockup comparison catches drift between approved design intent and implementation — drift that pixel-diff tests cannot catch because they compare implementation against implementation, not against design intent.

**Mockup comparison tool recommendation:** Upload both screenshots to Figma or use a simple browser overlay extension. No additional tooling required in CI.

---

## 7. Visual Completion Gate

A screen is **visually complete** when all of the following pass:

| Criterion | Method |
|---|---|
| Passes automated screenshot diff at all four breakpoints in both populated and empty states | Playwright `toHaveScreenshot()` |
| Portrait and NPC placeholder states all render correctly | Playwright portrait state tests (§5) |
| No CLS detected during portrait load | CLS measurement (§5) |
| No text overflow, truncation overflow, or layout collapse visible in screenshots | Human review of screenshots |
| Matches approved mockup within acceptable deviation (for screens with mockups) | Human review (§6) |
| Passes at desktop compact 1024×768 (most constrained desktop layout) | Playwright screenshot |
| At mobile 390×844: all primary actions reachable without horizontal scroll | Human review of mobile screenshot |

**The visual completion gate is a phase exit requirement.** The [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) lists which screens must pass for each phase's exit criteria. A phase cannot close with any screen in a visually incomplete state.

---

## 8. Screen Inventory for Visual QA

Screens are tested in the phase they are introduced. The table below maps screens to phases and test files.

| Screen | Phase introduced | Test file |
|---|---|---|
| Home / dashboard | 1 | `tests/visual/home.spec.ts` |
| Politician profile (own) | 1 | `tests/visual/profile-own.spec.ts` |
| Politician profile (other) | 1 | `tests/visual/profile-other.spec.ts` |
| Party page | 1 | `tests/visual/party.spec.ts` |
| National Assembly (read-only) | 1 | `tests/visual/assembly.spec.ts` |
| Electoral map (read-only) | 1 | `tests/visual/map.spec.ts` |
| Message inbox | 1 | `tests/visual/messages.spec.ts` |
| Statement feed | 1 | `tests/visual/feed.spec.ts` |
| Portrait upload flow | 1 | `tests/visual/portrait-upload.spec.ts` |
| Campaign action panel | 2 | `tests/visual/campaign.spec.ts` |
| Election results screen | 2 | `tests/visual/election-results.spec.ts` |
| Bill detail page | 2 | `tests/visual/bill.spec.ts` |
| Assembly vote UI | 2 | `tests/visual/assembly-vote.spec.ts` |
| Faction management | 2 | `tests/visual/faction.spec.ts` |
| Coalition negotiation workspace | 3 | `tests/visual/coalition.spec.ts` |
| Cabinet display | 3 | `tests/visual/cabinet.spec.ts` |
| Ministerial action panel | 3 | `tests/visual/minister.spec.ts` |
| Government programme | 3 | `tests/visual/government-programme.spec.ts` |
| Moderation queue (admin) | 4 | `tests/visual/admin-moderation.spec.ts` |
| Account settings | 4 | `tests/visual/settings.spec.ts` |
| Group message thread | 4 | `tests/visual/group-message.spec.ts` |

---

## 9. CI Integration

Visual QA runs as a separate CI job, after unit and integration tests pass:

```yaml
visual-qa:
  needs: [sim-core-unit, web-unit, integration]
  runs-on: ubuntu-latest
  steps:
    - name: Install Playwright browsers
      run: pnpm playwright install --with-deps chromium

    - name: Start application
      run: docker compose up -d && pnpm build && pnpm start &

    - name: Wait for server
      run: pnpm wait-on http://localhost:3000

    - name: Run visual tests — all breakpoints
      run: pnpm playwright test tests/visual/ --project=visual-desktop --project=visual-desktop-sm --project=visual-tablet --project=visual-mobile

    - name: Upload screenshots on failure
      if: failure()
      uses: actions/upload-artifact@v4
      with:
        name: visual-qa-failures
        path: tests/visual/screenshots/__failures__/
```

**On failure:** Playwright uploads diff images as CI artifacts. The reviewer inspects the diff to determine if it is a regression (must be fixed) or an intentional design change (reference must be updated).

---

*See also: [TESTING_STRATEGY.md](TESTING_STRATEGY.md) · [PERFORMANCE_QA_STRATEGY.md](PERFORMANCE_QA_STRATEGY.md) · [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md) · [PERFORMANCE_AND_BANDWIDTH_SPEC.md §4](PERFORMANCE_AND_BANDWIDTH_SPEC.md)*
