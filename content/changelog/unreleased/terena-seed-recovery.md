---
date: 2026-12-14
title: Preserve Terena party state when reseeding
summary: >-
  Preserve played party resources and leadership on seed retries, restore the
  native 2027 fallback and keep Terena's reference map independent of world presence.
tags: [terena, seeding, geography]
badges: [patch]
areas: [fullstack]
---

## What changed

- Fill missing Terena party fields without resetting existing treasury, membership, leaders, identity or political positions.
- Keep the fictional 2028 draft out of the native 2027 fallback, restoring its seed preflight without inventing national economic values.
- Keep the exact canonical map route available independently of live country access while retaining gameplay-page gates.
- Add a local runtime diagnostic and reproducible startup instructions. The 2028 preset remains unshipped and closed to character creation.
