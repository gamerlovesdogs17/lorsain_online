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
- Constitutional Court cards show that serving Justices hold no party, and a serving Justice cannot join a party.
- World backups record a digest of every collection. A reset now checks the backup and the unchanged world inside its exclusive admission step, and fails if anything changed.
- Added a local script that prepares a disposable owner-testing world with ready player, staff and political-role accounts.
