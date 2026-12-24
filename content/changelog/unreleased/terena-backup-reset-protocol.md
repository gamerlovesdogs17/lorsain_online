---
date: 2026-12-24
title: Consistent world backup and reset checks
summary: >-
  Terena backups now include their audit record and keep a stable digest, and a
  reset check no longer changes the world it compares.
tags: [terena, administration]
badges: [patch]
areas: [fullstack]
---

## What changed

- Backup and reset verification now use the same world reservation. During the check the reservation marks the world as reserved without changing its active flag or update time, so the saved digest stays valid until the reset starts.
- A reset refused because the world changed leaves no state change behind, and the world still matches the backup once the outside change is removed.
- The backup audit record is written and flushed before the snapshot, so it is part of the backup. The reservation marker is left out of the snapshot and digest.
- Creating a backup now holds the same reservation fence as a reset, and the backup fails if anything changes while it runs.
