# Concept D Review Packet

**Date:** 2026-12-11  
**Status:** Provisional visual direction — awaiting stakeholder approval before Phase 1 production  
**Open:** `prototypes/index.html` → Concept D, or `prototypes/concept-d/index.html`

## Decisions already locked

| Decision | Choice |
|---|---|
| Visual direction | Provisional Concept D (A≈60 / B≈25 / C≈15) |
| Launch cut | Phase 1 + Phase 2 MVP |
| Repository | Private during development |
| License | Proprietary (`LICENSE`, `package.json` UNLICENSED) |

## What to review

Browse all seven Concept D screens at desktop, tablet, and mobile. Screenshots:

[`docs/qa/concept-d/`](./qa/concept-d/) — 28 PNGs (`{screen}-{desktop|tablet|tablet-portrait|mobile}.png`).

Suggested pass order: Agenda → Messages → Assembly → Elections → Profile → Party → Create.

## Overflow findings (A/B/C)

Reproduced at 390px: A≈643, B≈467, C≈687 scroll widths. Cause: non-wrapping nav/masthead/status rows. Documented in [`OVERFLOW_INVESTIGATION.md`](./OVERFLOW_INVESTIGATION.md). Concept D measures **no horizontal overflow** on probed screens at 390px.

## Canon notes in prototypes

- Player: Elena Marik, Labour AM, District **C006** (Aurel plurality), Reform Labour caucus
- Parties and seat counts from `terena_parties.json`
- Geography: FDV + P01–P20; 48 STV districts C001–C048 from `terena_geography.json`
- Presidential dual-mandate world; no Prime Minister

## Explicit non-approval

This packet does **not** authorize Phase 1 scaffolding. Approve, request revisions, or reject Concept D first.
