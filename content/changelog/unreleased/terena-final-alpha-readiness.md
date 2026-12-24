---
date: 2026-12-24
title: Final Terena alpha readiness implementation
summary: >-
  Adds the world-write reset fence, NPC coalition and presidential decisions, opening
  institutions and committees, generated fictional portrait pilot, institutional
  redesigns, trimmed translations and measured performance results.
tags: [terena, npc, administration, portraits, performance]
badges: [minor]
areas: [fullstack]
---

## What changed

- Centralize world-write admission in the proxy so backup, reset and restoration reserve the world and return 409 for political, legislative, financial, account, auth and administrative writes while reads stay open. Full maintenance blocks player writes while keeping login and administrators available.
- Add Terena NPC coalition bargaining records, presidential sign-or-veto decisions and platform-aligned sponsorship, show NPC co-sponsors and bargains on bill detail, and restrict NPC co-sponsors to seated Assembly members. Coalition agreements do not yet change bill provisions, and no whip-level coordination is included.
- Initialize the Constitutional Court, Assembly floor leadership and all six Assembly committees during opening institution setup and in the owner-test fixture. Fix the office summary to count independent Assembly seats, and add a reusable owner-test institution fixture script.
- Add a generated fictional portrait pilot with explicit provenance and no fabricated consent, atomic and repairable portrait imports, persistent assignment and reserve support, and a CLI repair path. The pilot has 8 images. It is not the real-photograph strategy required for closed alpha; the licensed photographic pool, career-based assignment migration and administrator portrait controls remain open.
- Redesign the Court, executive, parties, factions, provinces, election and character pages with shared tokens, add a coalition directory route, and redirect the old Terena country elections page to the shared elections page.
- Trim route translation payloads, cache the shell bootstrap and merged locale namespaces, and record before-and-after response sizes and timings in the performance baseline.
- Move the native legislative and write-fence end-to-end harnesses into `scripts/rebase/e2e/`, preserve interrupted horizon and qualification evidence in `docs/rebase/evidence/`, and correct the final status record.
