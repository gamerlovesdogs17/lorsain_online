---
date: 2026-12-22
title: Stage 7 native political lifecycles, Assembly ballots and persistent-world upgrade coordination
summary: >-
  Replaced opening-world presidential dependencies with native Terena political
  records, repaired nomination delegate lifecycle and NPC ballot protection,
  corrected Assembly candidate churn, hardened upgrade-gate mutual exclusion
  and completed the Stage 7 browser and telemetry verification surfaces.
tags: [terena, elections, living-world, migrations, navigation]
badges: [minor]
areas: [backend, frontend, engine]
---

## What changed

- Terena presidential candidates, union delegates and NPP nomination voters now come from current native identity and political records, with a startup migration that backfills political background on the 530 opening NPPs. Delegates handle retirement, replacement and stale pre-freeze rolls through auditable roll history.
- Autonomous nomination voting casts ballots only for NPPs, resumes partial ballots without duplicates and leaves human-controlled characters untouched. Presidential elections with unresolved mandatory nomination gaps are held active instead of silently completing.
- Provincial party officers are assigned through native state-party organizations when the Terena provincial assembly phase runs, restoring legitimate Regional League and People's Movement participation.
- Terena Assembly candidacies use a district-seat assignment cap instead of the generic three-candidate cap, and incumbent matching respects the district constituency, removing duplicate candidacies and false replacement rounds.
- The upgrade gate now drains active turns, renews and fences the migration lease, rechecks after acquiring the turn lock and rejects gameplay mutations while maintenance blocks them.
- The living-world horizon report separates horizon reached, processing health, invariants and full qualification, fixes telemetry units and compact summaries, and preserves failure evidence.
- Added Stage 7 visual review coverage, fixed missing notification labels and redirected retired world routes.
- The National Assembly now elects a Speaker through a native Article IV, Section 2 lifecycle: two-turn nomination window, one-turn ballot, one-turn runoff, majority-of-votes-cast with Assembly-seat quorum, tie handling, replacement writs after vacancy, lost mandate, retirement, death or Acting-President duty suspension, and a temporary procedural presiding officer who cannot schedule legislation. NPP caucus nominations, endorsements and ballots use party, coalition, ideology, relationship, standing and strategic-interest scoring; human members keep exclusive control of their own nominations and ballots. The Assembly panel and `/api/country/TER/legislature/speaker` expose candidates, party positions, rounds, results, officeholder history and human actions, and historical Speaker terms are preserved.
- The compact mobile navbar hides redundant actions, settings, account and sign-out controls at the appropriate breakpoints while keeping every destination and control in the mobile menu; responsive coverage now checks 360px, 390px and 430px widths and the Assembly Speaker panel.
