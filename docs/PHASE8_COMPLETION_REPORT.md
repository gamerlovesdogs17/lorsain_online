# Phase 8 — Completion report

**RC evidence commit:** `7348f494b65f477d1aa1ac6404690d46189f721d`  
**Final tip (`origin/master`):** `3df3a7c5937236b29af9eed32f9dc35e1dcdfe4a`  
**Auto-deploy:** disabled  
**Production world:** paused / `awaiting_launch`  
**Phase 9:** not started  
**Branding:** concepts + PNG contact sheet ready — **awaiting stakeholder selection** (production mark unchanged)

Technical Phase 8 release-candidate criteria for Waves 8A–8L are met for stakeholder testing. Branding approval remains an external dependency and is **not** claimed as approved.

## Wave status (8A–8L)

| Wave | Classification |
| --- | --- |
| **8A** Auth continuity | Functionally verified |
| **8B** Portraits | Implemented; production stakeholder portrait = **post-deploy smoke** if prod inspect unavailable |
| **8C** Maps | Visually inspected |
| **8D** Party IA | Functionally verified |
| **8E** Leadership + 72h cooldown | Functionally verified |
| **8F** Admin offices | Functionally verified (cabinet + seat + leadership + audit) |
| **8G** Branding | Prepared — awaiting stakeholder approval |
| **8H** Onboarding | Functionally verified (J2r) |
| **8I** Visualization | Visually inspected |
| **8J** QoL / account bookmarks | Functionally verified |
| **8K** A11y / responsive / perf | Core a11y verified; proportionate local QA timings documented (not Render prod) |
| **8L** Journeys / regression | Launched integrity **50/50 ×2**; bookmarks; offices; J2r |

## Launched-world integrity

See `docs/qa/phase8/LAUNCHED_WORLD_CERTIFICATION.md`.

- Previous 45/47 failures traced to **test design** (vote window race; illegal `is_npc` restore), not unexplained fixture myths.
- Corrected tests + sequential suite: **50/50** twice on `lorsain_phase8_launch`.

## NPC legislative review

See `docs/qa/phase8/NPC_LEGISLATIVE_REVIEW.md`.

- Restored autonomous `maxActiveBills = 10`.
- `forceProposal` only when explicitly set (worker does not set it).

## Branding

- PNG: `docs/qa/phase8/branding-contact-sheet.png`
- HTML: `docs/qa/phase8/branding-contact-sheet.html`
- Embed SVG: `docs/qa/phase8/branding-contact-sheet-embed.svg`
- Assets:
  - `/brand/lorsain-mark.svg` (current)
  - `/brand/concepts/concept-a-monogram.svg`
  - `/brand/concepts/concept-b-hemicycle.svg`
  - `/brand/concepts/concept-c-civic-emblem.svg`
  - `/brand/concepts/concept-d-typographic.svg`
  - `/brand/concepts/concept-e-institution.svg`

## Portrait verification

- Code path: approved public variants retained during pending replacement (Phase 8B).
- Isolated QA: portraits render on assembly / party / profile journeys.
- **Production stakeholder candidate:** treat as required **post-deploy read-only smoke** unless authorized prod inspect is available before deploy.

## Performance & accessibility (proportionate)

Local QA (`:3011`, `lorsain_phase62`) — not Render production numbers:

| Route | Observation |
| --- | --- |
| Agenda / parties / assembly / create / bookmarks | Interactive in normal local use during J2r + visual pack |
| Auth | No menu flicker on Mira journey; AuthSessionProvider stable |
| A11y | Skip link present; themes usable; decorative portraits; keyboard focus styles shipped |
| Remaining (noncritical) | Full Render RUM / Lighthouse budgets deferred — not blocking RC |

## Deployment

See `docs/qa/phase8/DEPLOYMENT_CHECKLIST.md`. Do not deploy without stakeholder approval.

## Regression (final pass)

| Check | Result |
| --- | --- |
| `pnpm typecheck` (incl. sim-worker) | pass |
| Bookmark isolation script | pass |
| Office cert script | pass |
| Launched integrity ×2 | 50/50 |
| NPC introduce units | pass |

## Stakeholder dependencies

1. Branding concept selection (then favicon/mark swap in a later change).
2. Explicit deploy approval.
3. Optional production portrait smoke after deploy.
