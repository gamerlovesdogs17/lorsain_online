---
date: 2026-12-24
title: Recoverable Terena law book and safer world reset
summary: >-
  Terena's law book repairs incomplete installs, the Code keeps the law in force
  accurate, and world backups detect any change before a reset.
tags: [terena, legislation, administration, court, crises]
badges: [patch]
areas: [fullstack]
---

## What changed

- Terena law book installation now completes missing types, policies and baseline laws after an interruption. A second pass also repairs worlds that an earlier run marked complete after a partial install. Player-enacted laws and changed policy levels are kept.
- The Terena Code reads the law in force separately from its recent history, so an older active law stays authoritative and appears first in that law's history.
- Shared bill proposal and legislature data components now live in shared folders instead of a country route folder.
- Situation Room links highlight the crisis named in the query.
- Constitutional Court cards show that serving Justices hold no party. Serving Justices stay independent when they join a party, ratify a charter, move in a party split or go through membership repair; seating a Justice clears party membership.
- World backups record a digest of every collection and the index list. A reset checks the backup and the unchanged world inside its admission claim, and fails if anything changed. A new local restore script rebuilds an empty database from a verified backup, including indexes, then confirms document counts, digest and world fingerprint.
- Added a local script that prepares a disposable, paused owner-testing world with copied indexes and ready player, staff and political-role accounts.
