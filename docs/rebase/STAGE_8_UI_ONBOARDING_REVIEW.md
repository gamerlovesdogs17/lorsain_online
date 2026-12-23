# Stage 8 — Interface and onboarding review

Date: 2026-12-23
Branch: `rebase/ahd-integration`
Scope: onboarding from registration through the first meaningful political action, plus a focused discoverability/accessibility review of the affected player surfaces. No wholesale redesign; existing PPUSA visual system, grouped navigation, themes and mobile layout were preserved.

## Journey audited in code

| Step                      | Surface / handler                                                          | Finding                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Register                  | `/register` → `RegisterPageClient` → `POST /api/auth/register`             | Clear form validates required fields, passwords, terms, age and optional Turnstile; then logs in and redirects to `/create-character`. Good.                                                                                                                                                                                                                                         |
| Create character          | `/create-character` → `CreateCharacterClient` → `POST /api/auth/character` | Provides name, Terena home province, party choice (including independent), ideology sliders, background/education and stat point allocation with readable errors. Redirects to `/player`. Good.                                                                                                                                                                                      |
| First landing             | `/player` (`PlayerDashboardPage`)                                          | **Deficiency found.** The canonical getting-started checklist was not rendered on `/player`. New characters landed here and saw stats, "What you can do now" and career opportunities, but no progress checklist. The profile page had the checklist/First Days panel, so the player had to discover `/profile` first.                                                               |
| Checklist visibility      | `/profile` → `OnboardingFlaggedCard`                                       | **Deficiency found.** `OnboardingFlaggedCard` rendered `OnboardingChecklist` only when the PostHog `onboarding-checklist` flag assigned `"test"`. `usePostHogVariant` defaults to `"control"` when analytics consent or PostHog is unavailable, so a new private-beta player normally saw only the compact `NewPlayerBanner` link. The guide should not depend on analytics consent. |
| Suggested actions         | `/actions/suggestions`                                                     | Page exists with a "Getting started" category and action execution, but it was only reached through the banner/URL. `/player`'s "What you can do now" list did not link it.                                                                                                                                                                                                          |
| Join a party              | `/parties` → `/country/ter/parties/[id]` (`PartyHubPage`)                  | Party cards link to party hubs; hubs expose a "Join party" button with existing membership/join warnings. Player dashboard already linked to `/parties` for independents and to the party HQ for members. Good.                                                                                                                                                                      |
| Campaign / run for office | `/actions`, `/campaign-manager`, `/country/ter/elections`                  | Dashboard links to Actions and Campaign manager; country elections page renders `FirstCampaignPanel`; dashboard shows career opportunities and upcoming contests. Good after adding the suggested-actions link.                                                                                                                                                                      |
| Guided tutorial           | `TutorialCoachMount` / `TutorialWelcome` globally                          | Existing choice of experience/interests and coach; unaffected.                                                                                                                                                                                                                                                                                                                       |
| First days panel          | `/profile` → `FirstDaysPanel`                                              | Existing three-goal panel (campaign, join party, enter race) remains intact on profile, with safe re-open link.                                                                                                                                                                                                                                                                      |

## Changes made

1. **New `GettingStartedCard` (`src/components/onboarding/GettingStartedCard.tsx`)**
   - Server-rendered card using the canonical `loadOnboardingChecklist` steps (same definitions as profile/claim rewards: scout home region, join party, campaign action, vote, file for race, invest, company, union, read news).
   - Shows required-step progress, percentage and an accessible `role="progressbar"` with `aria-valuemin/max/now`; completed steps show a check with screen-reader text; incomplete steps link directly to the step target with descriptive `aria-label`; optional steps are marked.
   - Links to `/profile` for the full checklist and completion reward.
2. **Player dashboard integration (`src/app/player/page.tsx`)**
   - Loads the canonical checklist server-side only for active onboarding-window characters that have not dismissed it and have not claimed the reward; hides once all required steps are complete; failures fail closed to no card.
   - Adds "Suggested actions" (`/actions/suggestions`) as the first item under "What you can do now".
3. **Checklist made the default new-player card (`src/app/profile/components/OnboardingFlaggedCard.tsx`)**
   - Shows `OnboardingChecklist` whenever a checklist was derived, without requiring PostHog/consent. The compact `NewPlayerBanner` remains only as a fallback when no checklist was derived. Analytics still capture exposure/completion inside `OnboardingChecklist` (`usePostHogVariant("onboarding-checklist")` remains for event properties).
4. **First-campaign accessibility (`src/components/onboarding/FirstCampaignPanel.tsx`)**
   - Added `progressbar` semantics to the campaign progress bar and descriptive `aria-label` on each "Go" link so screen-reader and keyboard users know which step opens.
5. **Focused test (`src/components/onboarding/GettingStartedCard.test.tsx`)**
   - Verifies progress text, ARIA progressbar values, incomplete-step link/label, completed and optional markers.

## Checks run

- `npx vitest run src/components/onboarding/GettingStartedCard.test.tsx --maxWorkers=1` — 1 file, 1 test passed.
- `npm run typecheck` — all five partitions passed (`typecheck:lib` cached, app/tests partitions exit 0).
- `node scripts/architecture-audit.mjs` — 0 blocking findings (76 pre-existing warnings).
- Focused formatting via Prettier on changed files.

## Limits

- The affected pages were **not visually viewed in a browser** by this subagent (no screenshot or click-through was taken). Visual quality, dark/light contrast, mobile layout and keyboard traversal should be confirmed during the final browser/visual acceptance pass.
- No end-to-end registration-to-first-action browser test was run; the journey was verified by reading the routes/components and by a server-render component test. The existing Stage 7 browser and visual evidence predates these changes.
- Onboarding analytics consent/feature-flag experiments are no longer required for the checklist; downstream dashboards that segmented on the `onboarding-checklist` control/test assignment should be updated if that experiment is still tracked.
- New NPC autonomy activity presentation is owned by the main Stage 8 work; this review did not change election/endorsement/news displays.
