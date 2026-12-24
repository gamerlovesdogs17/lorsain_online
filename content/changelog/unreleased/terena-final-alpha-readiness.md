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
- Add Terena NPC coalition bargaining, coalition whips, presidential sign-or-veto decisions and platform-aligned sponsorship, and display NPC co-sponsors and bargains on bill detail.
- Initialize the Constitutional Court, Assembly floor leadership and all six Assembly committees during opening institution setup and in the owner-test fixture. Fix the office summary to count independent Assembly seats, and add a reusable owner-test institution fixture script.
- Add a generated fictional portrait pilot with explicit provenance and no fabricated consent, atomic and repairable portrait imports, persistent assignment and reserve support, and an administrator repair path. The pilot has 8 images; the catalogue does not claim the full target pool.
- Redesign the Court, executive, parties, factions, provinces, election and character pages with shared tokens, add a coalition directory route, and redirect the old Terena country elections page to the shared elections page.
- Trim route translation payloads, cache the shell bootstrap and merged locale namespaces, and record before-and-after response sizes and timings in the performance baseline.
